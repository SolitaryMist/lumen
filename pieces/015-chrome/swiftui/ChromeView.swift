// Lumen 015 · Chrome — SwiftUI
// A volume control with a liquid metal level.
//
// Source only: not compiled, not run on a device.
//
// The liquid is a 48-node spring chain (same integration as chrome.js, 240 Hz fixed step) whose width
// profile is drawn by ChromeLiquid.metal (.colorEffect, iOS 17+): a per-pixel mirror of a procedural
// studio. A matte body in SwiftUI shapes, an amber dot, and an AVAudioEngine source node that plays the
// music bed, the feedback voices and the flow hiss. Parameters match chrome.js; lengths are the web's
// design units (multiplied by u), times are seconds unless noted.

import SwiftUI
import AVFoundation
import GameController
import UIKit
import os

// MARK: - Parameters (synced with chrome.js)

enum ChromeP {
    static let volMin = 0, volMax = 100, volDefault = 84
    // geometry, landscape design units; the portrait layout draws the groove at ×0.5
    static let grooveX = 40.0, grooveW = 640.0, grooveH = 160.0, tailX = 56.0
    static let W = 128.0, lenMin = 128.0, lenSpan = 480.0
    static let beadD = 88.0, beadCx = 120.0
    static let scaleX0 = 120.0, scaleStep = 24.0, scaleCount = 21, dotD = 8.0, glowR = 22.0
    static func lengthOf(_ v: Double) -> Double { lenMin + lenSpan * clampD(v, 0, 100) / 100 }   // 128 … 608
    static func centreOf(_ v: Double) -> Double { 120 + 4.8 * v }                                 // head centre, tick, dot
    // liquid
    static let n = 48, dt = 1.0 / 240, maxSteps = 16
    static let headK = 306.0, headC = 12.5, headCReduced = 35.0
    static let ks = 3000.0, cs = 14.0, cg = 2.0, tauR = 0.14
    static let passes = 6, lambda = 0.35, aLo = 0.3, aHi = 1.8
    static let bulge = 0.10, bulgeE = 90.0, bulbFrom = 190.0, bulbTo = 64.0, headSoftMax = 16.0
    static let capillary = 20.0
    static let profN = 1281
    // bead
    static let beadEnter = 1, beadExit = 3, beadIn = 0.240, beadOut = 0.200, beadReduced = 0.120
    static let beadInEase = CubicBezier(0.3, 0, 0.1, 1), beadOutEase = CubicBezier(0.2, 0, 0, 1)
    static let quiverX = 0.06, quiverY = 0.04, quiverDecay = 8.0, quiverHz = 5.0
    static let glowScale = 1.25, glowDur = 0.400
    // shine
    static let key = 2.6, keyBoost = 1.0, tauS = 0.004, speedFull = 1100.0
    static let ry = 0.46, drift = 0.04, periodS = 7.5
    // input
    static let keyDelay = 0.400, keyEvery = 0.040, keyBig = 10, tween = 0.140
    // entry, guide and drift (no pointer)
    static let entryBead = 0.400, toPointer = 84, toDemo = 62
    static let guideEase = CubicBezier(0.65, 0, 0.35, 1)
    static let guideLegs: [(Double, Double, Double)] = [(62, 78, 0.700), (78, 42, 0.800)]
    static let driftMid = 60.0, driftAmp = 18.0, driftPeriod = 9.0
    // colours
    static let page = Color(red: 11 / 255, green: 11 / 255, blue: 12 / 255)
    static let body = Color(red: 21 / 255, green: 21 / 255, blue: 23 / 255)
    static let groove = Color(red: 10 / 255, green: 10 / 255, blue: 11 / 255)
    static let ink = Color(red: 232 / 255, green: 230 / 255, blue: 225 / 255)
    static let muted = Color(red: 138 / 255, green: 138 / 255, blue: 138 / 255)
    static let amber = Color(red: 1, green: 181 / 255, blue: 71 / 255)   // #FFB547
    // Inter: ascender 0.96875 em above the baseline, cap height 0.727 em
    static let ascent = 0.96875, capH = 0.727

    struct Layout { let bw, bh, br, edge, g, gx, gy, numBase, numSize, tickY, dotY: Double }
    static let land = Layout(bw: 720, bh: 432, br: 28, edge: 28, g: 1, gx: 40, gy: 134, numBase: 72, numSize: 56, tickY: 322, dotY: 346)
    static let port = Layout(bw: 360, bh: 400, br: 24, edge: 24, g: 0.5, gx: 20, gy: 166, numBase: 88, numSize: 44, tickY: 262, dotY: 282)

    // sound
    static let bedSeconds = 7.5, bedBpm = 96.0, bedPeak: Float = 0.63, bedCurve = 1.6, bedTau = 0.045
    static let zeroHold = 0.3, zeroRamp = 0.06, fadeIn = 0.3
    static let chords: [[Double]] = [[50, 53, 57, 60, 64], [50, 53, 57, 60, 62], [52, 55, 57, 62, 64]]
    static let bass: [Double] = [73.42, 58.27, 65.41]
    static let padGain = 0.045, padCents = 7.0, padXfade = 0.7, padCutoff = 900.0, padCutoffMod = 300.0, padQdB = 0.7
    static let bassGain = 0.20, bassOct = 0.25, bassAttack = 0.03, bassTau = 0.9, bassEnd = 2.4
    static let pluckPeak = 0.12, pluckPattern = [0, 2, 3, 4, 3, 2, 1, 2], pluckPartial = 2.76, pluckPartialGain = 0.12
    static let pluckAttack = 0.003, pluckTau = 0.13, pluckEnd = 0.52, pluckAccent: Set<Int> = [0, 4], pluckSoft = 0.65
    static let detentFrom = 1500.0, detentTo = 1100.0, detentTau = 0.006, detentAttack = 0.0004, detentEnd = 0.04
    static let detentPeakKey = 0.06, detentPeakDrag = 0.04, detentGap = 0.036
    static let dropDelay = 0.06, dropFrom = 540.0, dropTo = 180.0, dropTau = 0.038, dropNoiseHz = 2400.0
    static let dropNoiseTau = 0.006, dropNoiseGain = 0.4, dropEnd = 0.13, dropPeak = 0.10
    static let riseFrom = 220.0, riseTo = 400.0, riseTau = 0.03, riseEnd = 0.1, risePeak = 0.06
    static let flowFc = 700.0, flowFcSpan = 900.0, flowQ = 1.2, flowGain = 0.028, flowSpeed = 800.0, flowQuiet = 24.0
    static let edgeF = 700.0, edgeTau = 0.012, edgeEnd = 0.06, edgePeak = 0.07
    static let limit = 1.2
    static func gainOf(_ v: Int) -> Double { v <= 0 ? 0 : pow(Double(v) / 100, bedCurve) }
}

// MARK: - Math

@inline(__always) func clampD(_ v: Double, _ a: Double, _ b: Double) -> Double { min(b, max(a, v)) }
@inline(__always) func modD(_ a: Double, _ n: Double) -> Double { let r = a.truncatingRemainder(dividingBy: n); return r < 0 ? r + n : r }
@inline(__always) func jsRound(_ x: Double) -> Int { Int(floor(x + 0.5)) }

struct CubicBezier {
    let ax, bx, cx, ay, by, cy: Double
    init(_ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double) {
        cx = 3 * x1; bx = 3 * (x2 - x1) - cx; ax = 1 - cx - bx
        cy = 3 * y1; by = 3 * (y2 - y1) - cy; ay = 1 - cy - by
    }
    private func sx(_ t: Double) -> Double { ((ax * t + bx) * t + cx) * t }
    private func sy(_ t: Double) -> Double { ((ay * t + by) * t + cy) * t }
    private func dx(_ t: Double) -> Double { (3 * ax * t + 2 * bx) * t + cx }
    func callAsFunction(_ p: Double) -> Double {
        if p <= 0 { return 0 }
        if p >= 1 { return 1 }
        var t = p
        for _ in 0..<8 {
            let e = sx(t) - p, d = dx(t)
            if abs(e) < 1e-9 { return sy(t) }
            if abs(d) < 1e-6 { break }
            t -= e / d
        }
        var lo = 0.0, hi = 1.0
        t = p
        for _ in 0..<60 {
            let v = sx(t)
            if abs(v - p) < 1e-10 { break }
            if v < p { lo = t } else { hi = t }
            t = (lo + hi) / 2
        }
        return sy(t)
    }
}
func easeOutCubic(_ x: Double) -> Double { 1 - pow(1 - clampD(x, 0, 1), 3) }

// MARK: - Liquid: spring chain and width profile (same as chrome.js)

final class Chain {
    var q: [Double], u: [Double], F: [Double]
    var Vr: Double, p: Double, pv = 0.0, f: Double
    init(_ v0: Double) {
        let N = ChromeP.n, L = ChromeP.lengthOf(v0)
        q = (0..<N).map { L * Double($0) / Double(N - 1) }
        u = [Double](repeating: 0, count: N); F = u
        Vr = v0; p = L; f = v0
    }
    func step(_ f: Double, _ dt: Double, k: Double, c: Double) {
        let N = ChromeP.n
        self.f = f
        Vr += (f - Vr) * dt / ChromeP.tauR
        pv += (k * (ChromeP.lengthOf(f) - p) - c * pv) * dt; p += pv * dt
        q[N - 1] = p; u[N - 1] = pv
        let rest = ChromeP.lengthOf(Vr) / Double(N - 1)
        for j in 0..<N { F[j] = 0 }
        for j in 0..<(N - 1) {
            let s = ChromeP.ks * (q[j + 1] - q[j] - rest) + ChromeP.cs * (u[j + 1] - u[j])
            F[j] += s; F[j + 1] -= s
        }
        for j in 1..<(N - 1) { u[j] += (F[j] - ChromeP.cg * u[j]) * dt; q[j] += u[j] * dt }
        q[0] = 0; u[0] = 0
    }
}

enum Liquid {
    /// the head may run at most 16 u past the 100 mark (it eases in)
    static func headDraw(_ p: Double) -> Double {
        let m = ChromeP.lengthOf(100), s = ChromeP.headSoftMax
        return p <= m ? p : m + s * tanh((p - m) / s)
    }
    /// the amber dot and the number both read the drawn head of the liquid (value units)
    static func headValue(_ p: Double) -> Double { (headDraw(p) - ChromeP.lenMin) / 4.8 }
    static func headNumber(_ p: Double) -> Int { Int(clampD(Double(jsRound(headValue(p))), 0, 100)) }
    /// the key brightens with the filling speed (6th power, so only the release flick reaches the top)
    static func keyGain(_ S: Double) -> Double { ChromeP.key * (1 + ChromeP.keyBoost * pow(S, 6)) }
    static func quiver(_ s: Double) -> Double { s < 0 || s > 0.6 ? 0 : exp(-ChromeP.quiverDecay * s) * sin(2 * .pi * ChromeP.quiverHz * s) }
    static func glowAt(_ s: Double) -> Double {
        if s < 0 { return 1 }
        let r = 0.08, up = clampD(s / r, 0, 1), down = clampD((ChromeP.glowDur + r - s) / r, 0, 1)
        return 1 + (ChromeP.glowScale - 1) * min(up, down)
    }

    /// segment stretch ratios after surface tension smoothing
    static func ratios(_ c: Chain, flat: Bool) -> [Double] {
        let N = ChromeP.n, rest = ChromeP.lengthOf(c.Vr) / Double(N - 1)
        var a = (0..<(N - 1)).map { j in flat ? 1.0 : clampD(rest / max(c.q[j + 1] - c.q[j], 1e-3), ChromeP.aLo, ChromeP.aHi) }
        for _ in 0..<ChromeP.passes {
            let b = a
            for j in 1..<(N - 2) { a[j] = b[j] + ChromeP.lambda * (b[j - 1] - 2 * b[j] + b[j + 1]) }
        }
        return a
    }

    private static var AV = [Double](repeating: 0, count: ChromeP.profN)
    private static var XL = [Double](repeating: 0, count: ChromeP.profN)
    private static func blur(_ arr: inout [Double], _ r0: Double) {
        let r = jsRound(r0); if r < 1 { return }
        let n = arr.count, w = Double(2 * r + 1)
        for _ in 0..<3 {
            let tmp = arr
            var acc = 0.0
            for k in -r...r { acc += tmp[min(max(k, 0), n - 1)] }
            for i in 0..<n { arr[i] = acc / w; acc += tmp[min(i + r + 1, n - 1)] - tmp[max(i - r, 0)] }
        }
    }

    /// Width along the groove, one sample every 0.5 u from x 40 to 680, written into `out` (1281 floats).
    /// Returns the liquid's ends (x0, x1) in groove units.
    static func profile(_ c: Chain, beta: Double, qv: Double, flat: Bool, out: inout [Float]) -> (x0: Double, x1: Double) {
        let N = ChromeP.n, a = ratios(c, flat: flat), q = c.q
        let pDraw = headDraw(c.p), sc = pDraw / max(c.p, 1e-6)
        let qm = (0..<(N - 1)).map { 0.5 * (q[$0] + q[$0 + 1]) * sc }
        let len0 = pDraw, x00 = ChromeP.tailX
        let lenB = len0 + (ChromeP.beadD - len0) * beta
        let x0B = x00 + (ChromeP.beadCx - ChromeP.beadD / 2 - x00) * beta
        let sx = 1 + ChromeP.quiverX * qv, sy = 1 - ChromeP.quiverY * qv
        let mid = x0B + lenB / 2, len = lenB * sx, x0 = mid - len / 2, x1 = mid + len / 2
        // pass 1: stretch ratio along the groove (Catmull-Rom between segment centres)
        var j = 0
        for i in 0..<ChromeP.profN {
            let X = ChromeP.grooveX + Double(i) * 0.5
            let xl = clampD((X - x0) / len * len0, 0, len0)
            while j < N - 3 && qm[j + 1] < xl { j += 1 }
            var av: Double
            if xl <= qm[0] { av = a[0] } else if xl >= qm[N - 2] { av = a[N - 2] } else {
                let t = clampD((xl - qm[j]) / max(qm[j + 1] - qm[j], 1e-6), 0, 1)
                let p0 = a[max(j - 1, 0)], p1 = a[j], p2 = a[j + 1], p3 = a[min(j + 2, N - 2)]
                av = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
            }
            AV[i] = av; XL[i] = xl
        }
        // pass 2: capillary floor (three-pass box blur, radius 20 u)
        blur(&AV, ChromeP.capillary / 0.5)
        // pass 3: width. The column keeps the base width; only the head widens, at most +10 %, while it moves.
        let om = ChromeP.headK.squareRoot(), en = hypot(ChromeP.lengthOf(c.f) - c.p, c.pv / om)
        let bulge = flat ? 0 : ChromeP.bulge * tanh(en / ChromeP.bulgeE)
        func sst(_ x: Double) -> Double { x * x * x * (x * (x * 6 - 15) + 10) }
        // the two end caps take the width at their own base, so they stay round
        let capR = min(ChromeP.W / 2, (x1 - x0) / 2)
        let iL = jsRound((x0 + capR - ChromeP.grooveX) * 2), iR = jsRound((x1 - capR - ChromeP.grooveX) * 2)
        for i in 0..<ChromeP.profN {
            let ii = min(max(i, min(iL, iR)), max(iL, iR)), xl = XL[min(max(ii, 0), ChromeP.profN - 1)]
            let g = sst(clampD((xl - (len0 - ChromeP.bulbFrom)) / (ChromeP.bulbFrom - ChromeP.bulbTo), 0, 1))
            var w = ChromeP.W * (1 + bulge * g)
            w = (w + (ChromeP.beadD - w) * beta) * sy
            out[i] = Float(w)
        }
        return (x0, x1)
    }
}

// MARK: - Synthesis (same voices as chrome.js)

enum Synth {
    static func noise(_ n: Int, seed: UInt32) -> [Float] {
        var s: UInt32 = seed == 0 ? 1 : seed
        return (0..<n).map { _ in
            s ^= s << 13; s ^= s >> 17; s ^= s << 5
            return Float(Double(s) / 4294967295.0 * 2 - 1)
        }
    }
    static func env(_ t: Double, attack: Double, tau: Double, end: Double, tail: Double? = nil) -> Double {
        if t >= end { return 0 }
        var v = t <= attack ? t / attack : exp(-(t - attack) / tau)
        if let tail, t > tail { v *= clampD((end - t) / (end - tail), 0, 1) }
        return v
    }
    struct Biquad {
        var b0 = 0.0, b1 = 0.0, b2 = 0.0, a1 = 0.0, a2 = 0.0, x1 = 0.0, x2 = 0.0, y1 = 0.0, y2 = 0.0
        /// Web Audio "bandpass": constant 0 dB peak, Q as a plain Q
        mutating func bandpass(_ f: Double, q: Double, sr: Double) {
            let w0 = 2 * .pi * f / sr, alpha = sin(w0) / (2 * q), a0 = 1 + alpha
            b0 = alpha / a0; b1 = 0; b2 = -alpha / a0; a1 = -2 * cos(w0) / a0; a2 = (1 - alpha) / a0
        }
        /// Web Audio "lowpass": Q is a resonance in dB
        mutating func lowpass(_ f: Double, qdB: Double, sr: Double) {
            let w0 = 2 * .pi * f / sr, alpha = sin(w0) / (2 * pow(10, qdB / 20)), cw = cos(w0), a0 = 1 + alpha
            b0 = (1 - cw) / 2 / a0; b1 = (1 - cw) / a0; b2 = b0; a1 = -2 * cw / a0; a2 = (1 - alpha) / a0
        }
        mutating func run(_ x: Double) -> Double {
            let y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
            x2 = x1; x1 = x; y2 = y1; y1 = y
            return y
        }
    }
    /// sine with an exponential glide from → to, under the envelope chrome.js uses for every tone
    static func tone(from: Double, to: Double, tau: Double, attack: Double, end: Double, peak: Double, ampTau: Double, sr: Double) -> [Float] {
        let n = Int((end + 0.005) * sr)
        var out = [Float](repeating: 0, count: n), phase = 0.0
        for i in 0..<n {
            let t = Double(i) / sr
            out[i] = Float(sin(phase) * env(t, attack: attack, tau: ampTau, end: end, tail: end * 0.7) * peak)
            phase += 2 * .pi * (to + (from - to) * exp(-t / tau)) / sr
        }
        return out
    }
    static func detent(key: Bool, sr: Double) -> [Float] {
        tone(from: ChromeP.detentFrom, to: ChromeP.detentTo, tau: ChromeP.detentTau, attack: ChromeP.detentAttack,
             end: ChromeP.detentEnd, peak: key ? ChromeP.detentPeakKey : ChromeP.detentPeakDrag, ampTau: ChromeP.detentTau, sr: sr)
    }
    static func rise(sr: Double) -> [Float] {
        tone(from: ChromeP.riseFrom, to: ChromeP.riseTo, tau: ChromeP.riseTau, attack: 0.002, end: ChromeP.riseEnd, peak: ChromeP.risePeak, ampTau: 0.03, sr: sr)
    }
    static func edge(sr: Double) -> [Float] {
        tone(from: ChromeP.edgeF, to: ChromeP.edgeF, tau: 1, attack: 0.0005, end: ChromeP.edgeEnd, peak: ChromeP.edgePeak, ampTau: ChromeP.edgeTau, sr: sr)
    }
    /// the bead drop: a falling tone plus a short band-passed noise tick, on a bus at 0.10
    static func drop(sr: Double) -> [Float] {
        var out = tone(from: ChromeP.dropFrom, to: ChromeP.dropTo, tau: ChromeP.dropTau, attack: 0.001, end: ChromeP.dropEnd, peak: 1, ampTau: ChromeP.dropTau, sr: sr)
        let nz = noise(jsRound(sr * 0.05), seed: 0x015)
        var bp = Biquad(); bp.bandpass(ChromeP.dropNoiseHz, q: 1.4, sr: sr)
        for i in 0..<min(nz.count, out.count) {
            let t = Double(i) / sr
            out[i] += Float(bp.run(Double(nz[i])) * env(t, attack: 0.0005, tau: ChromeP.dropNoiseTau, end: 0.04) * ChromeP.dropNoiseGain)
        }
        return out.map { $0 * Float(ChromeP.dropPeak) }
    }

    private static func midiHz(_ m: Double) -> Double { 440 * pow(2, (m - 69) / 12) }
    /// whole cycles per loop, so held tones join at the seam
    private static func loopHz(_ f: Double) -> Double { (f * ChromeP.bedSeconds).rounded() / ChromeP.bedSeconds }
    /// equal-power crossfade, 700 ms wide, centred on each bar line (bar 3 wraps to bar 1)
    private static func padLevel(_ c: Int, _ t0: Double) -> Double {
        let bar = 2.5, h = ChromeP.padXfade / 2, t = modD(t0, 7.5)
        let own = Int(floor(t / bar)), into = t - Double(own) * bar
        if into < h {
            let x = (into + h) / (2 * h), prev = (own + 2) % 3
            return c == own ? sin(.pi / 2 * x) : c == prev ? cos(.pi / 2 * x) : 0
        }
        if into > bar - h {
            let x = (into - (bar - h)) / (2 * h), next = (own + 1) % 3
            return c == own ? cos(.pi / 2 * x) : c == next ? sin(.pi / 2 * x) : 0
        }
        return c == own ? 1 : 0
    }
    /// band-limited sawtooth (polyBLEP); the web build uses the Web Audio sawtooth
    private static func saw(_ ph: Double, _ dt: Double) -> Double {
        var v = 2 * ph - 1
        if ph < dt { let t = ph / dt; v -= t + t - t * t - 1 }
        else if ph > 1 - dt { let t = (ph - 1) / dt; v -= t * t + t + t + 1 }
        return v
    }
    /// The 7.5 s music bed, strictly periodic: rendered from 0.5 s early so every tail of the previous pass
    /// is present, then normalized to its peak (0.63).
    static func bed(sr: Double) -> [Float] {
        let PRE = 0.5, N = jsRound(ChromeP.bedSeconds * sr), P = jsRound(PRE * sr), total = P + N
        var mix = [Double](repeating: 0, count: total)
        // pads: 5 notes × 2 detuned saws per chord through one low-pass
        var lp = Biquad()
        var phases = [[Double]](repeating: [Double](repeating: 0, count: 10), count: 3)
        let freqs: [[Double]] = ChromeP.chords.map { ch in ch.flatMap { m in [-1.0, 1.0].map { d in loopHz(midiHz(m) * pow(2, d * ChromeP.padCents / 1200)) } } }
        for i in 0..<total {
            let at = Double(i) / sr - PRE
            lp.lowpass(ChromeP.padCutoff + ChromeP.padCutoffMod * sin(2 * .pi * at / ChromeP.bedSeconds), qdB: ChromeP.padQdB, sr: sr)
            var x = 0.0
            for c in 0..<3 {
                let lvl = ChromeP.padGain * padLevel(c, at)
                var s = 0.0
                for k in 0..<10 {
                    let dt = freqs[c][k] / sr
                    if lvl > 0 { s += saw(phases[c][k], dt) }
                    phases[c][k] += dt; if phases[c][k] >= 1 { phases[c][k] -= 1 }
                }
                x += lvl * s
            }
            mix[i] = lp.run(x)
        }
        // bass and plucks, for this pass and the tail of the previous one
        let bar = 60 / ChromeP.bedBpm * 4, eighth = bar / 8
        for b in 0..<3 {
            for shift in [-ChromeP.bedSeconds, 0] {
                // bass
                let wb = PRE + Double(b) * bar + shift
                if wb >= -2.5 {
                    let len = ChromeP.bassEnd, f = ChromeP.bass[b]
                    let i0 = max(0, jsRound(wb * sr)), i1 = min(total, jsRound((wb + len) * sr))
                    if i0 < i1 {
                        for i in i0..<i1 {
                            let t = Double(i) / sr - wb
                            let e = env(t, attack: ChromeP.bassAttack, tau: ChromeP.bassTau, end: len, tail: len - 0.1) * ChromeP.bassGain
                            mix[i] += e * (sin(2 * .pi * f * t) + ChromeP.bassOct * sin(2 * .pi * 2 * f * t))
                        }
                    }
                }
                // plucks
                for s in 0..<8 {
                    let w = PRE + Double(b) * bar + Double(s) * eighth + shift, len = ChromeP.pluckEnd
                    if w < 0 && w + len <= 0 { continue }
                    let f = midiHz(ChromeP.chords[b][ChromeP.pluckPattern[s]] + 12)
                    let vel = ChromeP.pluckAccent.contains(s) ? 1 : ChromeP.pluckSoft
                    let i0 = max(0, jsRound(w * sr)), i1 = min(total, jsRound((w + len) * sr))
                    if i0 >= i1 { continue }
                    for i in i0..<i1 {
                        let t = Double(i) / sr - w
                        let e = env(t, attack: ChromeP.pluckAttack, tau: ChromeP.pluckTau, end: len, tail: len - 0.07) * ChromeP.pluckPeak * vel
                        mix[i] += e * (sin(2 * .pi * f * t) + ChromeP.pluckPartialGain * sin(2 * .pi * f * ChromeP.pluckPartial * t))
                    }
                }
            }
        }
        var out = [Float](repeating: 0, count: N), pk: Float = 0
        for i in 0..<N { out[i] = Float(mix[P + i]); pk = max(pk, abs(out[i])) }
        let k = ChromeP.bedPeak / (pk > 0 ? pk : 1)
        for i in 0..<N { out[i] *= k }
        return out
    }
}

// MARK: - Audio: one source node mixes the bed, the feedback voices and the flow hiss

final class ChromeAudio {
    enum Voice: Int { case detentDrag = 0, detentKey, release, edge, drop }
    private let engine = AVAudioEngine()
    private var source: AVAudioSourceNode!
    let sr: Double
    private var voices: [[Float]] = []
    private struct Play { var buf: Int; var start: Int64 }
    private var plays: [Play] = []
    private var lock = os_unfair_lock()
    private var frames: Int64 = 0
    private var bed: [Float] = []
    private var bedPos = 0
    private var bedFade: Float = 0
    private var bedReady = false
    // volume: one-pole toward (v/100)^1.6 with τ 45 ms; at 0 it holds 300 ms, then ramps to true zero in 60 ms
    private var value = ChromeP.volDefault, vol: Double = 0, zeroFor = 0.0, rampFrom: Double? = nil, rampLeft = 0.0
    private var master: Float = 1, masterTarget: Float = 1
    // flow hiss: looped noise, band-pass and level follow the head speed (τ 20 ms)
    private let flowNoise: [Float]
    private var flowPos = 0, flowOn = true
    private var fc = ChromeP.flowFc, fcTarget = ChromeP.flowFc, fg = 0.0, fgTarget = 0.0
    private var bp = Synth.Biquad()
    private var started = false
    private let norm = Float(tanh(ChromeP.limit))

    init() {
        let s = AVAudioSession.sharedInstance().sampleRate
        sr = s > 0 ? s : 48000
        voices = [Synth.detent(key: false, sr: sr), Synth.detent(key: true, sr: sr), Synth.rise(sr: sr), Synth.edge(sr: sr), Synth.drop(sr: sr)]
        flowNoise = Synth.noise(jsRound(ChromeP.bedSeconds * sr), seed: 0x015)
        bp.bandpass(ChromeP.flowFc, q: ChromeP.flowQ, sr: sr)
        let format = AVAudioFormat(standardFormatWithSampleRate: sr, channels: 2)!
        source = AVAudioSourceNode(format: format) { [unowned self] _, _, count, abl in
            self.render(Int(count), UnsafeMutableAudioBufferListPointer(abl))
            return noErr
        }
        engine.attach(source)
        engine.connect(source, to: engine.mainMixerNode, format: format)
    }

    private func render(_ n: Int, _ abl: UnsafeMutableAudioBufferListPointer) {
        os_unfair_lock_lock(&lock)
        let base = frames, ps = plays, v = value, hasBed = bedReady, flowing = flowOn
        let fct = fcTarget, fgt = fgTarget, mt = masterTarget
        os_unfair_lock_unlock(&lock)
        let aVol = 1 - exp(-1 / (sr * ChromeP.bedTau)), aFlow = 1 - exp(-1 / (sr * 0.02))
        let fadeStep = Float(1 / (ChromeP.fadeIn * sr)), mStep = Float(1 / (0.020 * sr))
        for i in 0..<n {
            let gf = base + Int64(i)
            // volume
            if v == 0 {
                zeroFor += 1 / sr
                if zeroFor > ChromeP.zeroHold {
                    if rampFrom == nil { rampFrom = vol; rampLeft = ChromeP.zeroRamp }
                    rampLeft -= 1 / sr; vol = max(0, rampFrom! * (rampLeft / ChromeP.zeroRamp))
                } else { vol += (0 - vol) * aVol }
            } else { zeroFor = 0; rampFrom = nil; vol += (ChromeP.gainOf(v) - vol) * aVol }
            // bed
            var y: Float = 0
            if hasBed {
                y = bed[bedPos] * bedFade * Float(vol)
                bedPos += 1; if bedPos >= bed.count { bedPos = 0 }
                bedFade = min(1, bedFade + fadeStep)
            }
            // feedback voices and flow, through the static soft limiter tanh(1.2·x) / tanh(1.2)
            var fb: Float = 0
            for p in ps { let k = Int(gf - p.start); let b = voices[p.buf]; if k >= 0 && k < b.count { fb += b[k] } }
            if flowing {
                fc += (fct - fc) * aFlow; fg += (fgt - fg) * aFlow
                if i % 32 == 0 { bp.bandpass(fc, q: ChromeP.flowQ, sr: sr) }
                fb += Float(bp.run(Double(flowNoise[flowPos])) * fg)
                flowPos += 1; if flowPos >= flowNoise.count { flowPos = 0 }
            }
            y += tanh(Float(ChromeP.limit) * fb) / norm
            if master < mt { master = min(mt, master + mStep) } else if master > mt { master = max(mt, master - mStep) }
            y *= master
            for buf in abl { buf.mData?.assumingMemoryBound(to: Float.self)[i] = y }
        }
        os_unfair_lock_lock(&lock)
        frames = base + Int64(n)
        let done = frames
        plays.removeAll { p in Int(done - p.start) > voices[p.buf].count }
        os_unfair_lock_unlock(&lock)
    }

    func start(value v: Int, flow: Bool) {
        guard !started else { return }
        os_unfair_lock_lock(&lock); value = v; vol = ChromeP.gainOf(v); flowOn = flow; os_unfair_lock_unlock(&lock)
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)
        engine.prepare()
        started = (try? engine.start()) != nil
        let rate = sr
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let b = Synth.bed(sr: rate)
            guard let self else { return }
            os_unfair_lock_lock(&self.lock); self.bed = b; self.bedPos = 0; self.bedFade = 0; self.bedReady = true; os_unfair_lock_unlock(&self.lock)
        }
    }
    var isRunning: Bool { started }
    func stop() { engine.stop(); started = false }

    func setValue(_ v: Int) { os_unfair_lock_lock(&lock); value = v; os_unfair_lock_unlock(&lock) }
    func setSound(_ on: Bool) { os_unfair_lock_lock(&lock); masterTarget = on ? 1 : 0; os_unfair_lock_unlock(&lock) }
    /// head speed in u/s; below 24 u/s the hiss is fully off
    func setSpeed(_ s: Double) {
        let a = abs(s)
        os_unfair_lock_lock(&lock)
        fcTarget = ChromeP.flowFc + ChromeP.flowFcSpan * clampD(a / ChromeP.flowSpeed, 0, 1)
        fgTarget = ChromeP.flowGain * clampD((a - ChromeP.flowQuiet) / (ChromeP.flowSpeed - ChromeP.flowQuiet), 0, 1)
        os_unfair_lock_unlock(&lock)
    }
    func play(_ v: Voice, delay: Double = 0.003) {
        os_unfair_lock_lock(&lock)
        plays.append(Play(buf: v.rawValue, start: frames + Int64(delay * sr)))
        os_unfair_lock_unlock(&lock)
    }
}

// MARK: - Model: liquid, input, bead, entry

final class ChromeModel: ObservableObject {
    struct Frame {
        var widths: [Float]
        var x0: Double, x1: Double, K: Double, ry: Double, beta: Double
        var num: Int, dotV: Double, glow: Double, value: Int, settled: Bool
    }
    @Published private(set) var soundOn = true
    var reduced = false
    var hasPointer = false
    var haptic: () -> Void = {}

    private var chain = Chain(0)
    private var f = 0.0
    private(set) var value = ChromeP.volDefault
    private var drag: Double? = nil
    private var tween: (from: Double, to: Double, t0: Double)? = nil
    private var entry: (t0: Double, to: Int, released: Bool)? = nil
    private var demo: Double? = nil
    private var beta = 1.0
    private var bead = (dir: 1, t0: -1e9, from: 1.0)
    private var Sf = 0.0, vs = 0.0, glowT = -1e9
    private(set) var settled = false
    private var acc = 0.0, lastNow = 0.0, lastNum = 0
    private var booted = false
    private var widths = [Float](repeating: 0, count: ChromeP.profN)
    private let audio = ChromeAudio()
    private var lastTick = -1e9
    private var keyTimer: Timer?

    func boot(now: Double, reduced r: Bool) {
        guard !booted else { return }
        booted = true; reduced = r
        let to = hasPointer ? ChromeP.toPointer : ChromeP.toDemo
        if reduced {
            chain = Chain(Double(to)); f = Double(to); value = to; vs = Double(to); beta = 0
            bead = (-1, -1e9, 0); settled = true; lastNum = to
        } else {
            chain = Chain(0); f = 0; value = 0; vs = 0; beta = 1; bead = (1, -1e9, 1)
            entry = (now, to, false); lastNum = 0
        }
        lastNow = now
    }

    // sound
    private func ensureAudio() {
        if !audio.isRunning && soundOn { audio.start(value: value, flow: !reduced); audio.setSound(soundOn) }
    }
    func setSound(_ on: Bool) {
        soundOn = on
        if on { ensureAudio() }
        audio.setSound(on)
    }
    private func feel(_ v: ChromeAudio.Voice, now: Double) {
        if v == .detentDrag || v == .detentKey {
            if now - lastTick < ChromeP.detentGap { return }
            lastTick = now; haptic()
        }
        if audio.isRunning { audio.play(v) }
    }

    // value changes: number, amber dot, gain, bead state, detents
    private func commit(_ v0: Double, _ src: String, now: Double) {
        let v = Int(clampD(Double(jsRound(v0)), Double(ChromeP.volMin), Double(ChromeP.volMax)))
        let prev = value
        if v == prev { return }
        value = v; audio.setValue(v)
        if src == "drag" || src == "wheel" {
            let lo = min(prev, v), hi = max(prev, v)
            var cross = false, m = Int(ceil(Double(lo + 1) / 10)) * 10
            while m <= hi {
                if m != 0 && (v > prev ? (m <= v && m > prev) : (m >= v && m < prev)) { cross = true }
                m += 10
            }
            if cross && v != 0 { feel(.detentDrag, now: now) }
        } else if src == "key" && v != 0 { feel(.detentKey, now: now) }
        if v <= ChromeP.beadEnter && bead.dir < 0 { beadTo(1, now: now) }
        else if v >= ChromeP.beadExit && bead.dir > 0 { beadTo(-1, now: now) }
    }
    private func beadTo(_ dir: Int, now: Double) {
        bead = (dir, now, beta)
        if dir > 0 {
            glowT = now + (reduced ? ChromeP.beadReduced : ChromeP.beadIn)
            let t0 = now
            DispatchQueue.main.asyncAfter(deadline: .now() + ChromeP.dropDelay) { [weak self] in
                guard let self, self.bead.dir > 0, self.bead.t0 == t0 else { return }
                self.feel(.drop, now: CACurrentMediaTime())
            }
        } else { feel(.release, now: now) }
    }
    private func betaAt(_ now: Double) -> Double {
        let s = now - bead.t0
        if reduced { let x = clampD(s / ChromeP.beadReduced, 0, 1); return bead.dir > 0 ? bead.from + (1 - bead.from) * x : bead.from * (1 - x) }
        return bead.dir > 0 ? bead.from + (1 - bead.from) * ChromeP.beadInEase(s / ChromeP.beadIn) : bead.from * (1 - ChromeP.beadOutEase(s / ChromeP.beadOut))
    }

    // drive sources
    private func stopAuto() { demo = nil; if entry != nil { entry = nil; settled = true } }
    func pointerArrived() { hasPointer = true; stopAuto() }
    private func driveAt(_ now: Double) -> Double {
        if let d = drag { return d }
        if var e = entry {
            let s = now - e.t0
            if s < ChromeP.entryBead { return 0 }
            if !e.released { e.released = true; entry = e; beadTo(-1, now: now) }
            return Double(e.to)
        }
        if let d0 = demo {
            let s = now - d0
            var acc = 0.0
            for (a, b, dur) in ChromeP.guideLegs {
                if s < acc + dur { return a + (b - a) * ChromeP.guideEase((s - acc) / dur) }
                acc += dur
            }
            return ChromeP.driftMid - ChromeP.driftAmp * cos(2 * .pi * (s - acc) / ChromeP.driftPeriod)
        }
        if let t = tween {
            let x = (now - t.t0) / ChromeP.tween
            if x >= 1 { f = t.to; tween = nil; return f }
            return t.from + (t.to - t.from) * easeOutCubic(x)
        }
        return f
    }

    // pointer: x in landscape groove units
    func press(grooveX x: Double, now: Double) {
        ensureAudio(); stopAuto()
        let v = clampD((x - 120) / 4.8, 0, 100)
        drag = v; tween = nil
        commit(v, "drag", now: now)
    }
    func move(grooveX x: Double, now: Double) {
        guard drag != nil else { return }
        let v = clampD((x - 120) / 4.8, 0, 100)
        drag = v; commit(v, "drag", now: now)
    }
    func release() { if let d = drag { f = d }; drag = nil }
    var dragging: Bool { drag != nil }

    // keys: one step at once, then every 40 ms after 400 ms
    func stepBy(_ d: Int, now: Double) {
        ensureAudio(); stopAuto()
        let to = Int(clampD(Double(value + d), Double(ChromeP.volMin), Double(ChromeP.volMax)))
        if to == value { if d > 0 && value == ChromeP.volMax { feel(.edge, now: now) }; return }
        if reduced { f = Double(to); tween = nil } else { tween = (f, Double(to), now) }
        commit(Double(to), "key", now: now)
    }
    func setTo(_ v: Int, now: Double) {
        ensureAudio(); stopAuto()
        if v == value { return }
        if reduced { f = Double(v); tween = nil } else { tween = (f, Double(v), now) }
        commit(Double(v), "key", now: now)
    }
    func keyDown(_ act: @escaping () -> Void) {
        keyTimer?.invalidate(); act()
        keyTimer = Timer.scheduledTimer(withTimeInterval: ChromeP.keyDelay, repeats: false) { [weak self] _ in
            self?.keyTimer = Timer.scheduledTimer(withTimeInterval: ChromeP.keyEvery, repeats: true) { _ in act() }
        }
    }
    func keyUp() { keyTimer?.invalidate(); keyTimer = nil }

    /// one display frame: fixed 240 Hz physics steps, then the profile for the shader
    func frame(now: Double) -> Frame {
        let dtF = min(0.1, max(0, now - lastNow)); lastNow = now
        let fNow = driveAt(now)
        f = fNow
        if demo != nil { commit(fNow, "demo", now: now) }
        if let e = entry, e.released {
            // the number counts up with the liquid
            lastNum = Liquid.headNumber(chain.p)
            let s = now - e.t0 - ChromeP.entryBead
            if s > 0.4 && abs(chain.pv) < 6 && abs(ChromeP.lengthOf(fNow) - chain.p) < 2 {
                entry = nil; value = -1; commit(Double(e.to), "entry", now: now); f = Double(e.to); settled = true
                if !hasPointer && !reduced { demo = now }
            }
        }
        acc += dtF
        var n = 0
        let aS = 1 - exp(-ChromeP.dt / ChromeP.tauS), c = reduced ? ChromeP.headCReduced : ChromeP.headC
        while acc >= ChromeP.dt && n < ChromeP.maxSteps {
            chain.step(f, ChromeP.dt, k: ChromeP.headK, c: c)
            Sf += ((reduced ? 0 : clampD(max(chain.pv, 0) / ChromeP.speedFull, 0, 1)) - Sf) * aS
            vs = Liquid.headValue(chain.p)
            acc -= ChromeP.dt; n += 1
        }
        if n == ChromeP.maxSteps { acc = 0 }
        beta = betaAt(now)
        let qv = bead.dir > 0 && !reduced ? Liquid.quiver(now - bead.t0) : 0
        let ry = reduced ? ChromeP.ry : ChromeP.ry + ChromeP.drift * sin(2 * .pi * now / ChromeP.periodS)
        let ends = Liquid.profile(chain, beta: beta, qv: qv, flat: reduced, out: &widths)
        if entry == nil { lastNum = Liquid.headNumber(chain.p) }
        if audio.isRunning { audio.setSpeed(reduced ? 0 : chain.pv) }
        let dotV = entry != nil && entry!.released == false ? 0 : vs
        return Frame(widths: widths, x0: ends.x0, x1: ends.x1, K: Liquid.keyGain(Sf), ry: ry, beta: beta,
                     num: lastNum, dotV: dotV, glow: Liquid.glowAt(now - glowT), value: max(value, 0), settled: settled)
    }

    func teardown() { keyUp(); audio.stop() }
}

// MARK: - View

public struct ChromeView: View {
    @StateObject private var model = ChromeModel()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.displayScale) private var displayScale
    @FocusState private var focused: Bool
    @State private var hasPointer = GCMouse.current != nil
    @State private var grain: Image?

    public init() {}

    public var body: some View {
        GeometryReader { geo in
            let portrait = geo.size.width < 600 && geo.size.height > geo.size.width
            let L = portrait ? ChromeP.port : ChromeP.land
            let u = portrait ? min(720, geo.size.width * 0.92) / L.bw
                             : min(min(720, geo.size.width * 0.92) / L.bw, geo.size.height * 0.86 / L.bh)
            ZStack {
                ChromeP.page.ignoresSafeArea()
                grain.map { g in Rectangle().fill(ImagePaint(image: g, scale: 1 / displayScale)).opacity(0.03).ignoresSafeArea().allowsHitTesting(false) }
                TimelineView(.animation) { _ in
                    let f = model.frame(now: CACurrentMediaTime())
                    VStack(spacing: 24) {
                        device(L: L, u: u, f: f)
                        Text(hasPointer ? "Drag or use ← → · Shift for ±10" : "Tap to start sound")
                            .font(.custom("Inter", size: 13)).foregroundStyle(ChromeP.muted)
                            .opacity(f.settled ? 1 : 0)
                            .animation(reduceMotion ? nil : .easeOut(duration: 0.3), value: f.settled)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                VStack {
                    HStack {
                        Spacer()
                        Button { model.setSound(!model.soundOn) } label: {
                            (Text("Sound ").foregroundStyle(ChromeP.muted) + Text(model.soundOn ? "On" : "Off").foregroundStyle(ChromeP.ink))
                                .font(.custom("Inter", size: 13))
                        }
                        .accessibilityAddTraits(model.soundOn ? .isSelected : [])
                    }
                    Spacer()
                }
                .padding(.top, 20).padding(.trailing, 24)
            }
            .onAppear {
                if grain == nil { grain = Self.grainTile() }
                model.hasPointer = hasPointer
                model.haptic = { UIImpactFeedbackGenerator(style: .light).impactOccurred(intensity: 0.5) }
                model.boot(now: CACurrentMediaTime(), reduced: reduceMotion)
            }
            .onChange(of: reduceMotion) { _, r in model.reduced = r }
            .onReceive(NotificationCenter.default.publisher(for: .GCMouseDidConnect)) { _ in hasPointer = true; model.pointerArrived() }
            .onDisappear { model.teardown() }
        }
    }

    @ViewBuilder private func device(L: ChromeP.Layout, u: Double, f: ChromeModel.Frame) -> some View {
        let W = L.bw * u, H = L.bh * u
        ZStack(alignment: .topLeading) {
            // contact shadow
            Ellipse()
                .fill(RadialGradient(colors: [Color.black.opacity(0.75), .clear], center: .center, startRadius: 0, endRadius: W * 0.39))
                .frame(width: W * 0.78, height: 22 * u)
                .blur(radius: 14)
                .offset(x: W * 0.11, y: H - 11 * u + 6 * u)
            bodyFace(L: L, u: u, f: f)
        }
        .frame(width: W, height: H + 20 * u, alignment: .topLeading)
    }

    /// CSS-style angle (0° up, clockwise) to unit points across the box
    private func line(_ deg: Double) -> (UnitPoint, UnitPoint) {
        let a = deg * .pi / 180, dx = sin(a) / 2, dy = -cos(a) / 2
        return (UnitPoint(x: 0.5 - dx, y: 0.5 - dy), UnitPoint(x: 0.5 + dx, y: 0.5 + dy))
    }

    @ViewBuilder private func bodyFace(L: ChromeP.Layout, u: Double, f: ChromeModel.Frame) -> some View {
        let W = L.bw * u, H = L.bh * u, g = L.g
        let shape = RoundedRectangle(cornerRadius: L.br * u, style: .continuous)
        let gw = ChromeP.grooveW * g * u, gh = ChromeP.grooveH * g * u, gx = L.gx * u, gy = L.gy * u
        let l115 = line(115), l135 = line(135), l160 = line(160)
        let toBody = { (x: Double) -> Double in L.gx + (x - ChromeP.grooveX) * g }
        let e = L.edge * u
        let settleAnim: Animation? = reduceMotion ? nil : .easeOut(duration: 0.3)
        ZStack(alignment: .topLeading) {
            // matte body: base, narrow light band, top-left oblique light, bottom-right vignette, grain
            shape.fill(ChromeP.body)
            shape.fill(LinearGradient(stops: [.init(color: .clear, location: 0.20), .init(color: .white.opacity(0.035), location: 0.34), .init(color: .clear, location: 0.48)], startPoint: l115.0, endPoint: l115.1))
            shape.fill(LinearGradient(stops: [.init(color: .white.opacity(0.055), location: 0), .init(color: .clear, location: 0.42)], startPoint: l135.0, endPoint: l135.1))
            shape.fill(RadialGradient(stops: [.init(color: .black.opacity(0.25), location: 0), .init(color: .clear, location: 0.6)], center: .bottomTrailing, startRadius: 0, endRadius: max(W, H) * 1.2))
            if let grain { shape.fill(ImagePaint(image: grain, scale: 1 / displayScale)).opacity(0.03) }

            // amber dot: glow under everything else, pip above it
            let dx = toBody(ChromeP.centreOf(f.dotV)) * u, dy = L.dotY * u, gr = ChromeP.glowR * 2 * u * f.glow
            Circle()
                .fill(RadialGradient(stops: [.init(color: ChromeP.amber.opacity(0.22), location: 0), .init(color: ChromeP.amber.opacity(0.08), location: 0.6), .init(color: ChromeP.amber.opacity(0), location: 1)], center: .center, startRadius: 0, endRadius: gr / 2))
                .frame(width: gr, height: gr)
                .offset(x: dx - gr / 2, y: dy - gr / 2)
                .allowsHitTesting(false)
            Circle().fill(ChromeP.amber)
                .frame(width: ChromeP.dotD * u, height: ChromeP.dotD * u)
                .offset(x: dx - ChromeP.dotD * u / 2, y: dy - ChromeP.dotD * u / 2)
                .allowsHitTesting(false)

            // labels
            Text("LUMEN")
                .font(.custom("Inter", size: 13).weight(.semibold)).tracking(13 * 0.12).foregroundStyle(ChromeP.muted)
                .fixedSize()
                .offset(x: e, y: e + ChromeP.capH * 13 - ChromeP.ascent * 13)
                .opacity(f.settled ? 1 : 0).offset(y: f.settled || reduceMotion ? 0 : 4).animation(settleAnim, value: f.settled)
            let nfs = L.numSize * u
            Text("\(f.num)")
                .font(.custom("Inter", size: nfs).weight(.medium).monospacedDigit()).tracking(-0.02 * nfs).foregroundStyle(ChromeP.ink)
                .fixedSize()
                .frame(width: W - e, alignment: .trailing)
                .offset(y: L.numBase * u - ChromeP.ascent * nfs)
                .accessibilityHidden(true)
            let fs = min(32, max(22, 32 * u))
            Text("Chrome")
                .font(.custom("Inter", size: fs).weight(.medium)).tracking(-0.03 * fs).foregroundStyle(ChromeP.ink)
                .fixedSize()
                .offset(x: e, y: H - e - ChromeP.ascent * fs)
                .opacity(f.settled ? 1 : 0).offset(y: f.settled || reduceMotion ? 0 : 4).animation(settleAnim, value: f.settled)
            Text("Nº 015")
                .font(.custom("Inter", size: 13).monospacedDigit()).foregroundStyle(ChromeP.muted)
                .fixedSize()
                .frame(width: W - e, alignment: .trailing)
                .offset(y: H - e - ChromeP.ascent * 13)
                .opacity(f.settled ? 1 : 0).offset(y: f.settled || reduceMotion ? 0 : 4).animation(settleAnim, value: f.settled)

            // bevel round the groove
            RoundedRectangle(cornerRadius: gh / 2 + 2 * g * u)
                .fill(LinearGradient(stops: [.init(color: .white.opacity(0.10), location: 0), .init(color: .clear, location: 0.6)], startPoint: l160.0, endPoint: l160.1))
                .frame(width: gw + 4 * g * u, height: gh + 4 * g * u)
                .offset(x: gx - 2 * g * u, y: gy - 2 * g * u)
                .allowsHitTesting(false)
            groove(f: f, gw: gw, gh: gh, g: g, u: u)
                .offset(x: gx, y: gy)
            // keyboard focus ring
            Capsule().stroke(ChromeP.ink.opacity(0.6), lineWidth: 2)
                .frame(width: gw + 8, height: gh + 8)
                .offset(x: gx - 4, y: gy - 4)
                .opacity(focused ? 1 : 0)
                .allowsHitTesting(false)
            // scale ticks
            ForEach(0..<ChromeP.scaleCount, id: \.self) { k in
                let major = k % 2 == 0, th = (major ? 12.0 : 6.0) * g * u, tw = 2 / displayScale
                Rectangle().fill(ChromeP.ink.opacity(major ? 0.40 : 0.22))
                    .frame(width: tw, height: th)
                    .offset(x: (toBody(ChromeP.scaleX0 + ChromeP.scaleStep * Double(k)) * u * displayScale / 2).rounded() * 2 / displayScale, y: L.tickY * u - th / 2)
                    .allowsHitTesting(false)
            }
        }
        .frame(width: W, height: H, alignment: .topLeading)
        .clipShape(shape)
        .overlay(shape.strokeBorder(LinearGradient(stops: [.init(color: .white.opacity(0.14), location: 0), .init(color: .white.opacity(0.03), location: 0.4), .init(color: .white.opacity(0.02), location: 1)], startPoint: l160.0, endPoint: l160.1), lineWidth: 1))
        .shadow(color: .black.opacity(0.7), radius: 3, y: 2)
    }

    @ViewBuilder private func groove(f: ChromeModel.Frame, gw: Double, gh: Double, g: Double, u: Double) -> some View {
        let toGroove = { (x: Double) -> Double in ChromeP.grooveX + x / (g * u) }
        ZStack(alignment: .topLeading) {
            ChromeP.groove
            // floor: lip shadow at the top, a darker far end, a 1 pt light at the bottom
            LinearGradient(colors: [.black.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom).frame(height: 12 * g * u)
            HStack(spacing: 0) {
                Spacer(minLength: 0)
                LinearGradient(colors: [.clear, .black.opacity(0.25)], startPoint: .leading, endPoint: .trailing).frame(width: 24 * g * u)
            }
            VStack(spacing: 0) { Spacer(minLength: 0); Color.white.opacity(0.06).frame(height: 1) }
            // the liquid
            Rectangle().fill(.white)
                .colorEffect(ShaderLibrary.chromeLiquid(
                    .float2(Float(gw), Float(gh)),
                    .float(Float(gw / ChromeP.grooveW)),       // points per groove unit
                    .float(Float(displayScale)),
                    .floatArray(f.widths),
                    .float4(Float(f.x0), Float(f.x1), Float(f.K), Float(f.ry)),
                    .float(Float(f.beta))))
        }
        .frame(width: gw, height: gh)
        .clipShape(Capsule())
        .contentShape(Capsule())
        .gesture(DragGesture(minimumDistance: 0)
            .onChanged { v in
                let now = CACurrentMediaTime(), x = toGroove(v.location.x)
                if model.dragging { model.move(grooveX: x, now: now) } else { model.press(grooveX: x, now: now) }
            }
            .onEnded { _ in model.release() })
        .focusable()
        .focused($focused)
        .onKeyPress(phases: [.down, .up]) { press in
            if press.phase == .up { model.keyUp(); return .ignored }
            let big = press.modifiers.contains(.shift) ? ChromeP.keyBig : 1
            let m = model
            switch press.key {
            case .rightArrow, .upArrow: m.keyDown { m.stepBy(big, now: CACurrentMediaTime()) }
            case .leftArrow, .downArrow: m.keyDown { m.stepBy(-big, now: CACurrentMediaTime()) }
            case .pageUp: m.keyDown { m.stepBy(ChromeP.keyBig, now: CACurrentMediaTime()) }
            case .pageDown: m.keyDown { m.stepBy(-ChromeP.keyBig, now: CACurrentMediaTime()) }
            case .home: m.setTo(0, now: CACurrentMediaTime())
            case .end: m.setTo(100, now: CACurrentMediaTime())
            default: return .ignored
            }
            return .handled
        }
        .accessibilityElement()
        .accessibilityLabel("Volume")
        .accessibilityValue("\(f.value) percent")
        .accessibilityAdjustableAction { dir in
            switch dir {
            case .increment: model.stepBy(1, now: CACurrentMediaTime())
            case .decrement: model.stepBy(-1, now: CACurrentMediaTime())
            @unknown default: break
            }
        }
    }

    /// 128 px monochrome noise tile, same seed as the web grain.
    static func grainTile() -> Image {
        let n = 128
        var s: UInt32 = 0x9e37
        var px = [UInt8](repeating: 0, count: n * n * 4)
        for i in 0..<(n * n) {
            s ^= s << 13; s ^= s >> 17; s ^= s << 5
            let v: UInt8 = s > UInt32.max / 2 ? 255 : 0
            px[i * 4] = v; px[i * 4 + 1] = v; px[i * 4 + 2] = v; px[i * 4 + 3] = 255
        }
        let cs = CGColorSpaceCreateDeviceRGB()
        let ctx = CGContext(data: &px, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        return Image(decorative: ctx.makeImage()!, scale: 1)
    }
}

#Preview { ChromeView() }
