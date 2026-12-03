// Lumen 014 · Tempo — SwiftUI
// A tempo dial that keeps the beat.
//
// Source only: not compiled, not run on a device.
//
// Three anodized drums drawn by TempoDrums.metal (.colorEffect, iOS 17+), a matte body in
// SwiftUI shapes, an amber lamp, and an AVAudioEngine source node that mixes pre-rendered
// click / beat / accent voices on a sample counter. Parameters match tempo.js; the layout is
// the 360-wide portrait design (body 360×400). Times are seconds unless noted, lengths are
// design points (multiplied by u).

import SwiftUI
import AVFoundation
import GameController
import UIKit
import os

// MARK: - Parameters (synced with tempo.js)

enum TempoP {
    static let bpmMin = 40.0, bpmMax = 240.0, bpmDefault = 128.0
    static let dragPerBpm = 20.0                     // pt per BPM, up = faster
    static let rubber = 0.3, rubberMax = 1.2
    static let tapDistance = 6.0, tapTime = 0.35
    static let inertiaK = 4.0, inertiaVmax = 300.0, inertiaVmin = 12.0, inertiaHandoff = 4.0, velWindow = 0.08
    // detent spring 420 / 30 / 1 → SwiftUI .spring(response: 0.31, dampingFraction: 0.73)
    static let stiffness = 420.0, damping = 30.0, mass = 1.0
    static let springResponse = 0.31, springDamping = 0.73
    static let jumpEase = (0.22, 1.0, 0.36, 1.0), jumpMin = 0.160, jumpPer = 0.022, jumpMax = 0.520
    static let entryDur = 0.9, entryStagger = [0.12, 0.06, 0.0], entryEase = (0.22, 1.0, 0.36, 1.0)
    static let guideEase = (0.65, 0.0, 0.35, 1.0)
    static let guideLegs: [(Double, Double, Double)] = [(128, 140, 0.7), (140, 120, 0.6)]
    static let driftMid = 130.0, driftAmp = 10.0, driftPeriod = 10.0

    // geometry (design points)
    static let bodyW = 360.0, bodyH = 400.0, bodyR = 24.0
    static let winX = 16.0, winY = 100.0, winW = 328.0, winH = 208.0, winR = 14.0
    static let lampX = 180.0, lampY = 58.0, unitY = 340.0, edge = 24.0
    static let drumW = 96.0, pitch = 80.0, radius = 127.32
    static let blurSamples = 9, blurMax = 56.0

    // lamp
    static let lampFloor = 0.06, lampRise = 0.012
    static let beatPeak = 0.62, beatTau = 0.120, accentPeak = 1.0, accentTau = 0.160, tauShare = 0.4
    static let reducedScale = 0.5, reducedRise = 0.040, reducedTau = 0.080
    static let amber = (255.0, 181.0, 71.0), lampOff = (42.0, 30.0, 16.0)

    // sound
    static let clickPeak: Float = 0.12, clickGap = 0.022
    static let clickPitch: [Float] = [1.00, 0.96, 1.04, 0.98, 1.03, 0.97, 1.02, 0.99]
    static let beatPeakGain: Float = 0.20, accentPeakGain: Float = 0.30, thunkPeak: Float = 0.09
    static let lookInterval = 0.025, lookAhead = 0.12, firstBeat = 0.06

    // colors
    static let page = Color(red: 11 / 255, green: 11 / 255, blue: 12 / 255)
    static let bodyColor = Color(red: 21 / 255, green: 21 / 255, blue: 23 / 255)
    static let winColor = Color(red: 10 / 255, green: 10 / 255, blue: 11 / 255)
    static let ink = Color(red: 232 / 255, green: 230 / 255, blue: 225 / 255)
    static let muted = Color(red: 138 / 255, green: 138 / 255, blue: 138 / 255)
    static let amberColor = Color(red: 1, green: 181 / 255, blue: 71 / 255)
}

// MARK: - Math

@inline(__always) func clampD(_ v: Double, _ a: Double, _ b: Double) -> Double { min(b, max(a, v)) }
@inline(__always) func smoothD(_ a: Double, _ b: Double, _ v: Double) -> Double { let t = clampD((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
@inline(__always) func modD(_ a: Double, _ n: Double) -> Double { let r = a.truncatingRemainder(dividingBy: n); return r < 0 ? r + n : r }

struct CubicBezier {
    let x1, y1, x2, y2: Double
    init(_ c: (Double, Double, Double, Double)) { x1 = c.0; y1 = c.1; x2 = c.2; y2 = c.3 }
    func callAsFunction(_ p: Double) -> Double {
        if p <= 0 { return 0 }; if p >= 1 { return 1 }
        let cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx
        let cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by
        var t = p
        for _ in 0..<8 {
            let x = ((ax * t + bx) * t + cx) * t - p, d = (3 * ax * t + 2 * bx) * t + cx
            if abs(x) < 1e-7 || abs(d) < 1e-6 { break }
            t -= x / d
        }
        t = clampD(t, 0, 1)
        return ((ay * t + by) * t + cy) * t
    }
}

/// Display position: integers are sticky (slope 0.5), half steps run fast (slope 1.5).
func displayPos(_ x: Double) -> Double { x - (0.5 / (2 * .pi)) * sin(2 * .pi * x) }
/// Odometer carry → [hundreds, tens, ones] drum positions in faces.
func drumPositions(_ x: Double) -> [Double] {
    let b = displayPos(x)
    return [floor(b / 100) + smoothD(99, 100, modD(b, 100)), floor(b / 10) + smoothD(9, 10, modD(b, 10)), b]
}

struct LampBeat { var t: Double; var accent: Bool; var interval: Double }
func lampLevel(_ t: Double, _ beats: [LampBeat], reduced: Bool) -> Double {
    var m = 0.0
    for b in beats {
        var peak = b.accent ? TempoP.accentPeak : TempoP.beatPeak
        var tau = min(b.accent ? TempoP.accentTau : TempoP.beatTau, TempoP.tauShare * b.interval)
        var rise = TempoP.lampRise
        if reduced { peak *= TempoP.reducedScale; tau = min(TempoP.reducedTau, tau); rise = TempoP.reducedRise }
        let d = t - b.t
        var e = 0.0
        if d >= -rise && d <= 0 { let u = (d + rise) / rise; e = peak * (1 - pow(1 - u, 3)) }
        else if d > 0 { e = peak * exp(-d / tau) }
        m = max(m, e)
    }
    return TempoP.lampFloor + (1 - TempoP.lampFloor) * m
}

// MARK: - Synthesis (same voices as tempo.js; each buffer is normalized to unit peak)

enum Synth {
    static func noise(_ n: Int, seed: UInt32) -> [Float] {
        var s: UInt32 = seed == 0 ? 1 : seed
        return (0..<n).map { _ in
            s ^= s << 13; s ^= s >> 17; s ^= s << 5
            return Float(Double(s) / 4294967295.0 * 2 - 1)
        }
    }
    /// RBJ band-pass, constant 0 dB peak (the Web Audio "bandpass" form).
    static func bandpass(_ x: [Float], f: Float, q: Float, sr: Float) -> [Float] {
        let w0 = 2 * Float.pi * f / sr, alpha = sin(w0) / (2 * q), a0 = 1 + alpha
        let b0 = alpha / a0, b2 = -alpha / a0, a1 = -2 * cos(w0) / a0, a2 = (1 - alpha) / a0
        var y = [Float](repeating: 0, count: x.count)
        var x1: Float = 0, x2: Float = 0, y1: Float = 0, y2: Float = 0
        for i in 0..<x.count {
            let v = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2
            x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v
        }
        return y
    }
    /// Linear attack from 0, exponential decay, optional linear fade from `tail` to `end`, zero after.
    static func env(_ t: Float, attack: Float, tau: Float, end: Float, tail: Float? = nil) -> Float {
        if t >= end { return 0 }
        var v = t <= attack ? t / attack : exp(-(t - attack) / tau)
        if let tail, t > tail { v *= max(0, (end - t) / (end - tail)) }
        return v
    }
    static func normalize(_ x: [Float], peak: Float = 1) -> [Float] {
        let m = x.map { abs($0) }.max() ?? 1
        return m > 0 ? x.map { $0 / m * peak } : x
    }
    static func click(pitch: Float, sr: Float) -> [Float] {
        let n = Int(0.040 * sr)
        let nz = bandpass(noise(Int(0.030 * sr), seed: 0x014), f: 3200 * pitch, q: 1.4, sr: sr)
        var out = [Float](repeating: 0, count: n)
        var phase: Float = 0
        for i in 0..<n {
            let t = Float(i) / sr
            let a = i < nz.count ? nz[i] * env(t, attack: 0.0004, tau: 0.005, end: 0.030) : 0
            let f = 800 * pitch + (1500 * pitch - 800 * pitch) * exp(-t / 0.010)
            let b = sin(phase) * 0.5 * env(t, attack: 0.0004, tau: 0.009, end: 0.040)
            phase += 2 * .pi * f / sr
            out[i] = a + b
        }
        return normalize(out)
    }
    static func beat(accent: Bool, sr: Float) -> [Float] {
        let f: Float = accent ? 1320 : 880, tau: Float = accent ? 0.026 : 0.022
        let n = Int(0.120 * sr)
        let nz = bandpass(noise(Int(0.002 * sr), seed: 0x2400), f: 2400, q: 1, sr: sr)
        var out = [Float](repeating: 0, count: n)
        for i in 0..<n {
            let t = Float(i) / sr
            var v = sin(2 * .pi * f * t) + 0.25 * sin(2 * .pi * f * 2.76 * t)
            if i < nz.count { v += 0.15 * nz[i] }
            out[i] = v * env(t, attack: 0.001, tau: tau, end: 0.120, tail: 0.100)
        }
        return normalize(out)
    }
    static func thunk(sr: Float) -> [Float] {
        let n = Int(0.060 * sr)
        return (0..<n).map { i in let t = Float(i) / sr; return sin(2 * .pi * 700 * t) * env(t, attack: 0.0005, tau: 0.012, end: 0.060) * TempoP.thunkPeak }
    }
}

// MARK: - Audio: sample-counted mixer on AVAudioEngine

final class TempoAudio {
    private let engine = AVAudioEngine()
    private var source: AVAudioSourceNode!
    let sr: Double
    private var clicks: [[Float]] = [], beat: [Float] = [], accent: [Float] = [], thunk: [Float] = []
    private struct Voice { var buf: Int; var start: Int64; var gain: Float }
    private var voices: [Voice] = []
    private var lock = os_unfair_lock()
    private var frames: Int64 = 0              // frames rendered so far
    private var gain: Float = 1, gainTarget: Float = 1
    private var started = false

    init() {
        sr = AVAudioSession.sharedInstance().sampleRate > 0 ? AVAudioSession.sharedInstance().sampleRate : 48000
        let f = Float(sr)
        clicks = TempoP.clickPitch.map { Synth.click(pitch: $0, sr: f) }
        beat = Synth.beat(accent: false, sr: f)
        accent = Synth.beat(accent: true, sr: f)
        thunk = Synth.thunk(sr: f)
        let format = AVAudioFormat(standardFormatWithSampleRate: sr, channels: 2)!
        source = AVAudioSourceNode(format: format) { [unowned self] _, _, count, abl in
            self.render(Int(count), UnsafeMutableAudioBufferListPointer(abl))
            return noErr
        }
        engine.attach(source)
        engine.connect(source, to: engine.mainMixerNode, format: format)
    }

    private func buffer(_ i: Int) -> [Float] {
        switch i { case 0..<8: return clicks[i]; case 8: return beat; case 9: return accent; default: return thunk }
    }

    private func render(_ n: Int, _ abl: UnsafeMutableAudioBufferListPointer) {
        os_unfair_lock_lock(&lock)
        let base = frames, vs = voices
        os_unfair_lock_unlock(&lock)
        let step = 1 / Float(0.020 * sr)          // Sound on/off: 20 ms linear ramp
        for i in 0..<n {
            let gf = base + Int64(i)
            var y: Float = 0
            for v in vs {
                let k = Int(gf - v.start)
                let b = buffer(v.buf)
                if k >= 0 && k < b.count { y += b[k] * v.gain }
            }
            // static compressor shape from tempo.js: threshold −6 dBFS, ratio 12, knee 0
            let a = abs(y)
            if a > 0.5 { y = (y < 0 ? -1 : 1) * (0.5 + (a - 0.5) / 12) }
            if gain < gainTarget { gain = min(gainTarget, gain + step) } else if gain > gainTarget { gain = max(gainTarget, gain - step) }
            y *= gain
            for buf in abl { buf.mData?.assumingMemoryBound(to: Float.self)[i] = y }
        }
        os_unfair_lock_lock(&lock)
        frames = base + Int64(n)
        voices.removeAll { v in Int(base + Int64(n) - v.start) > buffer(v.buf).count }
        os_unfair_lock_unlock(&lock)
    }

    func start() {
        guard !started else { return }
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)
        engine.prepare()
        started = (try? engine.start()) != nil
    }
    func stop() { engine.stop(); started = false }
    var isRunning: Bool { started }

    /// Current frame counter (what has been rendered, not yet heard).
    var now: Int64 { os_unfair_lock_lock(&lock); defer { os_unfair_lock_unlock(&lock) }; return frames }
    /// Seconds between rendering a frame and hearing it.
    var latency: Double { AVAudioSession.sharedInstance().outputLatency + AVAudioSession.sharedInstance().ioBufferDuration }

    func setSound(_ on: Bool) { os_unfair_lock_lock(&lock); gainTarget = on ? 1 : 0; os_unfair_lock_unlock(&lock) }
    private func add(_ buf: Int, at frame: Int64, gain: Float) {
        os_unfair_lock_lock(&lock); voices.append(Voice(buf: buf, start: frame, gain: gain)); os_unfair_lock_unlock(&lock)
    }
    func click(index: Int, gain: Float) { add(index % 8, at: now + Int64(0.003 * sr), gain: gain) }
    func beat(accent: Bool, at frame: Int64) { add(accent ? 9 : 8, at: frame, gain: accent ? TempoP.accentPeakGain : TempoP.beatPeakGain) }
    func thunkNow() { add(10, at: now + Int64(0.003 * sr), gain: 1) }
    func cancel(after frame: Int64) { os_unfair_lock_lock(&lock); voices.removeAll { $0.start > frame && $0.buf >= 8 && $0.buf <= 9 }; os_unfair_lock_unlock(&lock) }
}

// MARK: - Model: physics, input, metronome

final class TempoModel: ObservableObject {
    enum Mode { case rest, drag, inertia, spring, tween, demo }

    @Published var running = false
    @Published var soundOn = true
    @Published var bpm = Int(TempoP.bpmDefault)
    @Published var settled = false

    var reduced = false
    var x = TempoP.bpmDefault, v = 0.0, target = TempoP.bpmDefault, mode: Mode = .rest
    private var tween: (from: Double, to: Double, t0: Double, dur: Double)?
    private var entryT0: Double?, demoT0: Double?
    private var last: Double?
    private var drag: (x0: Double, t0: Double, moved: Double, hist: [(Double, Double)], bounded: Bool)?
    private var prevRound = Int(TempoP.bpmDefault), lastClick = -1.0, clickIdx = 0
    private var prevDrums = drumPositions(TempoP.bpmDefault), drumVel = [0.0, 0.0, 0.0]
    private var fadeFrom: [Double]?, fadeAt = 0.0
    private var visBeats: [LampBeat] = [], audioBeats: [LampBeat] = []
    private var demoBeatN = 0

    private var audio: TempoAudio?
    private var timer: Timer?
    private var nextBeat: Int64 = 0, beatNo = 0
    private let haptic = UIImpactFeedbackGenerator(style: .light)

    // frame output for the view
    struct Frame { var samples: [[Double]]; var weights: [Double]; var fade: [Double]; var lamp: Double; var spill: Bool }

    private let easeJump = CubicBezier(TempoP.jumpEase), easeEntry = CubicBezier(TempoP.entryEase), easeGuide = CubicBezier(TempoP.guideEase)

    func boot(now: Double, reduced: Bool) {
        self.reduced = reduced
        if reduced { settled = true; visBeats = [LampBeat(t: now + TempoP.lampRise, accent: true, interval: 1e9)] }
        else { entryT0 = now }
    }

    // MARK: input
    private func ensureAudio() -> TempoAudio {
        if let a = audio { if !a.isRunning { a.start() }; return a }
        let a = TempoAudio(); a.setSound(soundOn); a.start(); audio = a; return a
    }
    func endDemo() { if mode == .demo { demoT0 = nil; visBeats = []; springTo(x, v: 0) } }
    func pointerArrived() { endDemo() }

    func dragChanged(dy: Double, distance: Double, time: Double) {
        if entryT0 != nil { return }
        if drag == nil {
            _ = ensureAudio(); endDemo()
            let x0 = reduced ? x : clampD(x, TempoP.bpmMin - TempoP.rubberMax, TempoP.bpmMax + TempoP.rubberMax)
            drag = (x0, time, 0, [(time, x0)], false); mode = .drag; v = 0
        }
        guard var d = drag else { return }
        d.moved = max(d.moved, distance)
        var nx = d.x0 + (-dy) / TempoP.dragPerBpm
        if nx > TempoP.bpmMax {
            if !d.bounded && nx > TempoP.bpmMax + 0.5 { d.bounded = true; audio?.thunkNow() }
            nx = TempoP.bpmMax + min(TempoP.rubberMax, (nx - TempoP.bpmMax) * TempoP.rubber)
        } else if nx < TempoP.bpmMin {
            if !d.bounded && nx < TempoP.bpmMin - 0.5 { d.bounded = true; audio?.thunkNow() }
            nx = TempoP.bpmMin - min(TempoP.rubberMax, (TempoP.bpmMin - nx) * TempoP.rubber)
        }
        if reduced { nx = clampD(nx.rounded(), TempoP.bpmMin, TempoP.bpmMax) }
        x = nx
        d.hist.append((time, nx))
        while d.hist.count > 2, time - d.hist[0].0 > TempoP.velWindow { d.hist.removeFirst() }
        drag = d
    }

    func dragEnded(time: Double) {
        guard let d = drag else {
            // a press with no movement reaches here only through the tap path
            return
        }
        drag = nil
        if d.moved < TempoP.tapDistance && time - d.t0 < TempoP.tapTime { springTo(d.x0, v: 0); toggle(); return }
        if reduced { target = clampD(x.rounded(), TempoP.bpmMin, TempoP.bpmMax); x = target; mode = .rest; return }
        // least-squares slope over the last 80 ms
        var vel = 0.0
        let h = d.hist, n = Double(h.count)
        if h.count >= 2 {
            let t0 = h[0].0
            var st = 0.0, sx = 0.0, stt = 0.0, stx = 0.0
            for (t, xv) in h { let tt = t - t0; st += tt; sx += xv; stt += tt * tt; stx += tt * xv }
            let den = n * stt - st * st
            vel = den > 1e-12 ? (n * stx - st * sx) / den : 0
        }
        if let lastT = h.last?.0, time - lastT > TempoP.velWindow { vel = 0 }
        vel = clampD(vel, -TempoP.inertiaVmax, TempoP.inertiaVmax)
        if abs(vel) < TempoP.inertiaVmin { vel = 0 }
        if x > TempoP.bpmMax || x < TempoP.bpmMin || vel == 0 { springTo(clampD(x, TempoP.bpmMin, TempoP.bpmMax), v: 0) }
        else { v = vel; mode = .inertia }
    }

    func springTo(_ t: Double, v nv: Double? = nil) {
        target = clampD(t.rounded(), TempoP.bpmMin, TempoP.bpmMax)
        if let nv { v = nv }
        mode = .spring; tween = nil
    }

    func jump(_ delta: Int, now: Double) {
        _ = ensureAudio(); endDemo()
        if entryT0 != nil { return }
        let base: Double = mode == .tween ? (tween?.to ?? x) : (mode == .spring ? target : x.rounded())
        let to = clampD(base + Double(delta), TempoP.bpmMin, TempoP.bpmMax)
        if to == base && (base == TempoP.bpmMin || base == TempoP.bpmMax) { audio?.thunkNow(); return }
        if reduced { x = to; target = to; v = 0; mode = .rest; return }
        let d = abs(to - x)
        if d <= 2 { springTo(to) }
        else { mode = .tween; v = 0; tween = (x, to, now, clampD(TempoP.jumpMin + TempoP.jumpPer * d, TempoP.jumpMin, TempoP.jumpMax)) }
    }
    func jumpTo(_ value: Double, now: Double) { jump(Int(value - (mode == .rest ? x.rounded() : target)), now: now) }

    // MARK: metronome
    func toggle() { running ? stop() : start() }
    func start() {
        let a = ensureAudio()
        running = true; beatNo = 0
        nextBeat = a.now + Int64(TempoP.firstBeat * a.sr)
        schedule()
        timer = Timer.scheduledTimer(withTimeInterval: TempoP.lookInterval, repeats: true) { [weak self] _ in self?.schedule() }
    }
    func stop() {
        running = false; timer?.invalidate(); timer = nil
        if let a = audio { a.cancel(after: a.now); audioBeats.removeAll { $0.t > Double(a.now) / a.sr } }
    }
    private func schedule() {
        guard let a = audio, running else { return }
        while nextBeat < a.now + Int64(TempoP.lookAhead * a.sr) {
            let b = clampD(x.rounded(), TempoP.bpmMin, TempoP.bpmMax), iv = 60 / b, accent = beatNo % 4 == 0
            a.beat(accent: accent, at: nextBeat)
            audioBeats.append(LampBeat(t: Double(nextBeat) / a.sr, accent: accent, interval: iv))
            if audioBeats.count > 8 { audioBeats.removeFirst() }
            nextBeat += Int64(iv * a.sr); beatNo += 1
        }
    }
    func setSound(_ on: Bool) { soundOn = on; audio?.setSound(on) }

    // MARK: frame
    func frame(now: Double, hasPointer: Bool) -> Frame {
        let dt = clampD(now - (last ?? now), 0, 0.05); last = now
        var dr: [Double]
        if let t0 = entryT0 {
            let t = now - t0
            let from = [0.0, 4.0, 0.0], to = [1.0, 12.0, 18.0]
            dr = (0..<3).map { i in from[i] + (to[i] - from[i]) * easeEntry(clampD((t - TempoP.entryStagger[i]) / TempoP.entryDur, 0, 1)) }
            if t >= TempoP.entryDur + TempoP.entryStagger.max()! {
                entryT0 = nil; dr = drumPositions(x); prevDrums = dr; drumVel = [0, 0, 0]
                DispatchQueue.main.async { self.settled = true }
                visBeats = [LampBeat(t: now + TempoP.lampRise, accent: true, interval: 1e9)]
                if !hasPointer && !reduced { mode = .demo; demoT0 = now + 0.4 }
            }
        } else {
            step(dt > 0 ? dt : 1 / 60, now: now)
            if mode == .demo {
                let r = clampD(x.rounded(), TempoP.bpmMin, TempoP.bpmMax), iv = 60 / r
                if visBeats.last.map({ now >= $0.t }) ?? true {
                    let lastT = visBeats.last?.t
                    let t = (lastT != nil && now - lastT! < iv ? lastT! : now) + iv
                    demoBeatN += 1
                    visBeats.append(LampBeat(t: t, accent: demoBeatN % 4 == 0, interval: iv))
                    if visBeats.count > 4 { visBeats.removeFirst() }
                }
            }
            let r = Int(x.rounded())
            if r != prevRound {
                let inRange = { (n: Int) in n >= Int(TempoP.bpmMin) && n <= Int(TempoP.bpmMax) }
                if inRange(r) && inRange(prevRound) && mode != .demo { click(rate: abs(v), now: now) }
                if reduced { fadeFrom = drumPositions(Double(prevRound)); fadeAt = now }
                prevRound = r
                let shown = Int(clampD(Double(r), TempoP.bpmMin, TempoP.bpmMax))
                if shown != bpm { DispatchQueue.main.async { self.bpm = shown } }
            }
            dr = drumPositions(reduced ? clampD(Double(r), TempoP.bpmMin, TempoP.bpmMax) : x)
        }
        for i in 0..<3 { let vel = dt > 0 ? (dr[i] - prevDrums[i]) / dt : 0; drumVel[i] = drumVel[i] * 0.4 + vel * 0.6 }
        prevDrums = dr

        var samples: [[Double]], weights: [Double], fade = [0.0, 0.0, 0.0]
        if reduced {
            let a = fadeFrom != nil ? clampD((now - fadeAt) / 0.120, 0, 1) : 1
            if a < 1, let f = fadeFrom { samples = [f, dr]; weights = [1 - a, a] } else { samples = [dr]; weights = [1] }
        } else {
            let spans = drumVel.map { clampD(abs($0) * TempoP.pitch / 60, 0, TempoP.blurMax) / TempoP.pitch }
            if (spans.max() ?? 0) * TempoP.pitch < 0.25 { samples = [dr]; weights = [1] }
            else {
                samples = (0..<TempoP.blurSamples).map { k in
                    let f = Double(k) / Double(TempoP.blurSamples - 1) - 0.5
                    return (0..<3).map { i in dr[i] - f * spans[i] * (drumVel[i] < 0 ? -1 : 1) }
                }
                weights = Array(repeating: 1 / Double(TempoP.blurSamples), count: TempoP.blurSamples)
            }
            fade = drumVel.map { 0.35 * smoothD(1000, 3000, abs($0) * TempoP.pitch) }
        }
        var L = lampLevel(now, visBeats, reduced: reduced)
        if let a = audio { L = max(L, lampLevel(Double(a.now) / a.sr - a.latency, audioBeats, reduced: reduced)) }
        return Frame(samples: samples, weights: weights, fade: fade, lamp: L, spill: !reduced)
    }

    private func click(rate: Double, now: Double) {
        guard now - lastClick >= TempoP.clickGap else { return }
        lastClick = now
        guard let a = audio else { return }
        let vel = Float(0.75 + 0.25 * min(1, rate / 40))
        a.click(index: clickIdx, gain: TempoP.clickPeak * vel); clickIdx += 1
        haptic.impactOccurred(intensity: 0.6)
    }

    private func step(_ dt: Double, now: Double) {
        switch mode {
        case .tween:
            guard let tw = tween else { mode = .rest; return }
            let p = clampD((now - tw.t0) / tw.dur, 0, 1), px = x
            x = tw.from + (tw.to - tw.from) * easeJump(p); v = (x - px) / dt
            if p >= 1 { springTo(tw.to, v: 0) }
        case .inertia:
            let sub = max(1, Int(ceil(dt / 0.004))), h = dt / Double(sub)
            for _ in 0..<sub { x += v * h; v *= exp(-TempoP.inertiaK * h) }
            if x > TempoP.bpmMax + 0.5 || x < TempoP.bpmMin - 0.5 { audio?.thunkNow(); springTo(x > TempoP.bpmMax ? TempoP.bpmMax : TempoP.bpmMin, v: v * 0.3) }
            else if abs(v) < TempoP.inertiaHandoff { springTo(x) }
        case .spring:
            let sub = max(1, Int(ceil(dt / 0.002))), h = dt / Double(sub)
            for _ in 0..<sub { let a = (-TempoP.stiffness * (x - target) - TempoP.damping * v) / TempoP.mass; v += a * h; x += v * h }
            if abs(x - target) < 1e-4 && abs(v) < 1e-3 { x = target; v = 0; mode = .rest }
        case .demo:
            guard let t0 = demoT0 else { return }
            let t = now - t0
            var acc = 0.0
            for (a, b, d) in TempoP.guideLegs { if t < acc + d { x = a + (b - a) * easeGuide(max(0, t - acc) / d); return }; acc += d }
            x = TempoP.driftMid - TempoP.driftAmp * cos(2 * .pi * (t - acc) / TempoP.driftPeriod)
        default: break
        }
    }

    func teardown() { timer?.invalidate(); timer = nil; audio?.stop(); audio = nil }
}

// MARK: - Digit atlas (fill and etched edge, white on clear)

enum DigitAtlas {
    static func make(scale: CGFloat) -> (fill: Image, edge: Image) {
        let size = CGSize(width: TempoP.drumW, height: TempoP.pitch * 10)
        let base = UIFont(name: "Inter", size: 80) ?? .systemFont(ofSize: 80, weight: .medium)
        let wght = 0x77676874 // 'wght'
        let desc = base.fontDescriptor.addingAttributes([
            UIFontDescriptor.AttributeName(rawValue: kCTFontVariationAttribute as String): [wght: 500],
            .featureSettings: [[UIFontDescriptor.FeatureKey.type: kNumberSpacingType, UIFontDescriptor.FeatureKey.selector: kMonospacedNumbersSelector]]
        ])
        let font = UIFont(descriptor: desc, size: 80)
        let fmt = UIGraphicsImageRendererFormat(); fmt.scale = scale; fmt.opaque = false
        func draw(stroke: Bool) -> UIImage {
            UIGraphicsImageRenderer(size: size, format: fmt).image { _ in
                for d in 0..<10 {
                    var attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: UIColor.white]
                    if stroke { attrs[.strokeWidth] = 1.25; attrs[.strokeColor] = UIColor.white }   // 1 pt outline, 0.5 pt shows outside
                    let str = NSAttributedString(string: "\(d)", attributes: attrs)
                    let w = str.size().width
                    let baseline = CGFloat(d) * TempoP.pitch + TempoP.pitch / 2 + font.capHeight / 2
                    str.draw(at: CGPoint(x: (TempoP.drumW - w) / 2, y: baseline - font.ascender))
                }
            }
        }
        return (Image(uiImage: draw(stroke: false)), Image(uiImage: draw(stroke: true)))
    }
}

// MARK: - View

public struct TempoView: View {
    @StateObject private var model = TempoModel()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.displayScale) private var displayScale
    @FocusState private var focused: Bool
    @State private var atlas: (fill: Image, edge: Image)?
    @State private var atlasScale: CGFloat = 0
    @State private var hasPointer = GCMouse.current != nil
    @State private var grain: Image?

    public init() {}

    public var body: some View {
        GeometryReader { geo in
            let u = min(geo.size.width * 0.92, 720) / TempoP.bodyW
            ZStack {
                TempoP.page.ignoresSafeArea()
                VStack(spacing: 24) {
                    device(u: u)
                    Text(hasPointer ? "Press to start · drag or use ↑ ↓" : "Press to start")
                        .font(.custom("Inter", size: 13)).foregroundStyle(TempoP.muted)
                        .opacity(model.settled ? 1 : 0)
                        .animation(reduceMotion ? nil : .easeOut(duration: 0.3), value: model.settled)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                VStack {
                    HStack {
                        Spacer()
                        Button { model.setSound(!model.soundOn) } label: {
                            (Text("Sound ").foregroundStyle(TempoP.muted) + Text(model.soundOn ? "On" : "Off").foregroundStyle(TempoP.ink))
                                .font(.custom("Inter", size: 13))
                        }
                        .accessibilityAddTraits(model.soundOn ? .isSelected : [])
                    }
                    Spacer()
                }
                .padding(.top, 20).padding(.trailing, 24)
            }
            .onAppear {
                if atlas == nil || atlasScale != displayScale * u { atlasScale = displayScale * u; atlas = DigitAtlas.make(scale: atlasScale) }
                if grain == nil { grain = Self.grainTile() }
                model.boot(now: CACurrentMediaTime(), reduced: reduceMotion)
            }
            .onChange(of: reduceMotion) { _, r in model.reduced = r }
            .onReceive(NotificationCenter.default.publisher(for: .GCMouseDidConnect)) { _ in hasPointer = true; model.pointerArrived() }
            .onDisappear { model.teardown() }
        }
    }

    @ViewBuilder private func device(u: CGFloat) -> some View {
        let W = TempoP.bodyW * u, H = TempoP.bodyH * u, r = TempoP.bodyR * u
        ZStack(alignment: .topLeading) {
            // contact shadow
            Ellipse()
                .fill(RadialGradient(colors: [Color.black.opacity(0.75), .clear], center: .center, startRadius: 0, endRadius: W * 0.39))
                .frame(width: W * 0.78, height: 22 * u)
                .blur(radius: 14)
                .offset(x: W * 0.11, y: H - 11 * u + 6 * u)
            TimelineView(.animation) { _ in
                // one physics step per display frame, on the media clock
                bodyFace(u: u, W: W, H: H, r: r, frame: model.frame(now: CACurrentMediaTime(), hasPointer: hasPointer))
            }
        }
        .frame(width: W, height: H + 20 * u, alignment: .topLeading)
    }

    @ViewBuilder private func bodyFace(u: CGFloat, W: CGFloat, H: CGFloat, r: CGFloat, frame f: TempoModel.Frame) -> some View {
        let shape = RoundedRectangle(cornerRadius: r, style: .continuous)
        ZStack(alignment: .topLeading) {
            // matte body: base, oblique light, narrow band, bottom-right vignette, 3% grain
            shape.fill(TempoP.bodyColor)
            shape.fill(LinearGradient(stops: [.init(color: .white.opacity(0.055), location: 0), .init(color: .white.opacity(0), location: 0.42)],
                                      startPoint: .topLeading, endPoint: .bottomTrailing))
            shape.fill(LinearGradient(stops: [.init(color: .clear, location: 0.20), .init(color: .white.opacity(0.035), location: 0.34), .init(color: .clear, location: 0.48)],
                                      startPoint: UnitPoint(x: 0.05, y: 0.25), endPoint: UnitPoint(x: 0.95, y: 0.75)))
            shape.fill(RadialGradient(colors: [Color.black.opacity(0.25), .clear], center: .bottomTrailing, startRadius: 0, endRadius: max(W, H) * 0.72))
            if let grain { shape.fill(ImagePaint(image: grain, scale: 1 / displayScale)).opacity(0.03) }

            // lamp spill and glow sit under the text
            let L = f.lamp
            Circle().fill(RadialGradient(colors: [TempoP.amberColor.opacity(0.05), TempoP.amberColor.opacity(0)], center: .center, startRadius: 0, endRadius: 140 * u))
                .frame(width: 280 * u, height: 280 * u).opacity(f.spill ? L : 0)
                .position(x: TempoP.lampX * u, y: TempoP.lampY * u)
            Circle().fill(RadialGradient(stops: [.init(color: TempoP.amberColor.opacity(0.22), location: 0), .init(color: TempoP.amberColor.opacity(0.08), location: 0.6), .init(color: TempoP.amberColor.opacity(0), location: 1)],
                                         center: .center, startRadius: 0, endRadius: 46 * u))
                .frame(width: 92 * u, height: 92 * u).opacity(L)
                .position(x: TempoP.lampX * u, y: TempoP.lampY * u)

            // drum window
            drumWindow(u: u, frame: f)
                .offset(x: TempoP.winX * u, y: TempoP.winY * u)

            // lamp: ring, bead, highlight
            ZStack {
                Circle().fill(RadialGradient(colors: [Color(red: 58 / 255, green: 58 / 255, blue: 62 / 255), Color(red: 26 / 255, green: 26 / 255, blue: 29 / 255)],
                                             center: UnitPoint(x: 0.35, y: 0.3), startRadius: 0, endRadius: 15 * u * 1.1))
                    .overlay(Circle().stroke(Color.white.opacity(0.12), lineWidth: 1).offset(x: 0.5, y: 0.5).mask(Circle()))
                    .frame(width: 30 * u, height: 30 * u)
                Circle().fill(beadColor(L)).frame(width: 18 * u, height: 18 * u)
                Circle().fill(Color.white.opacity(0.25)).frame(width: 4 * u, height: 4 * u).offset(x: -4 * u, y: -4.5 * u)
            }
            .position(x: TempoP.lampX * u, y: TempoP.lampY * u)

            // labels
            Group {
                Text("LUMEN").font(.custom("Inter", size: 13).weight(.semibold)).tracking(13 * 0.12).foregroundStyle(TempoP.muted)
                    .position(x: TempoP.edge * u + 24, y: TempoP.edge * u + 6.5)
                Text("BPM").font(.custom("Inter", size: 13).weight(.semibold)).tracking(13 * 0.12).foregroundStyle(TempoP.muted)
                    .position(x: W / 2, y: TempoP.unitY * u)
                Text("Tempo").font(.custom("Inter", size: max(22, min(32, 32 * u))).weight(.medium)).tracking(-0.03 * 32 * u).foregroundStyle(TempoP.ink)
                    .fixedSize().frame(width: W - 2 * TempoP.edge * u, height: H - TempoP.edge * u, alignment: .bottomLeading)
                    .offset(x: TempoP.edge * u)
                Text("Nº 014").font(.custom("Inter", size: 13).monospacedDigit()).foregroundStyle(TempoP.muted)
                    .fixedSize().frame(width: W - TempoP.edge * u, height: H - TempoP.edge * u + 2, alignment: .bottomTrailing)
            }
            .opacity(model.settled ? 1 : 0)
            .offset(y: model.settled || reduceMotion ? 0 : 4)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.3), value: model.settled)
        }
        .frame(width: W, height: H)
        .overlay(shape.strokeBorder(LinearGradient(stops: [.init(color: .white.opacity(0.14), location: 0), .init(color: .white.opacity(0.03), location: 0.4), .init(color: .white.opacity(0.02), location: 1)],
                                                   startPoint: UnitPoint(x: 0.2, y: 0), endPoint: UnitPoint(x: 0.8, y: 1)), lineWidth: 1))
        .overlay(alignment: .bottom) { Rectangle().fill(Color.black.opacity(0.6)).frame(height: 1).padding(.horizontal, r) }
        .shadow(color: .black.opacity(0.7), radius: 3, x: 0, y: 2)
        .contentShape(shape)
        .gesture(DragGesture(minimumDistance: 0)
            .onChanged { g in model.dragChanged(dy: g.translation.height / u, distance: hypot(g.translation.width, g.translation.height), time: CACurrentMediaTime()) }
            .onEnded { _ in model.dragEnded(time: CACurrentMediaTime()) })
        .onContinuousHover { phase in if case .active = phase, !hasPointer { hasPointer = true; model.pointerArrived() } }
    }

    private func beadColor(_ L: Double) -> Color {
        let o = TempoP.lampOff, a = TempoP.amber
        return Color(red: (o.0 + (a.0 - o.0) * L) / 255, green: (o.1 + (a.1 - o.1) * L) / 255, blue: (o.2 + (a.2 - o.2) * L) / 255)
    }

    @ViewBuilder private func drumWindow(u: CGFloat, frame f: TempoModel.Frame) -> some View {
        let w = TempoP.winW * u, h = TempoP.winH * u
        let shape = RoundedRectangle(cornerRadius: TempoP.winR * u, style: .continuous)
        ZStack {
            if let atlas {
                let pos = f.samples.flatMap { $0.map { Float($0) } }
                let interp: Float = f.samples.count == TempoP.blurSamples ? 1 : 0
                Rectangle()
                    .colorEffect(ShaderLibrary.tempoDrums(
                        .float2(w, h),
                        .image(atlas.fill), .image(atlas.edge),
                        .floatArray(pos), .floatArray(f.weights.map { Float($0) }),
                        .float4(Float(f.samples.count), interp, Float(f.lamp), 0),
                        .float3(Float(f.fade[0]), Float(f.fade[1]), Float(f.fade[2]))))
            } else {
                TempoP.winColor
            }
            // window occlusion: top 28, bottom 20; 1 pt rim lines
            VStack(spacing: 0) {
                LinearGradient(colors: [Color.black.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom).frame(height: 28 * u)
                Spacer(minLength: 0)
                LinearGradient(colors: [.clear, Color.black.opacity(0.35)], startPoint: .top, endPoint: .bottom).frame(height: 20 * u)
            }
            VStack(spacing: 0) {
                Rectangle().fill(Color.black.opacity(0.8)).frame(height: 1)
                Spacer(minLength: 0)
                Rectangle().fill(Color.white.opacity(0.06)).frame(height: 1)
            }
        }
        .frame(width: w, height: h)
        .clipShape(shape)
        .overlay(shape.stroke(focused ? TempoP.ink.opacity(0.6) : .clear, lineWidth: 2).padding(-6))
        .focusable()
        .focused($focused)
        .onKeyPress(phases: [.down, .repeat]) { press in
            let big = press.modifiers.contains(.shift) ? 10 : 1, now = CACurrentMediaTime()
            switch press.key {
            case .upArrow, .rightArrow: model.jump(big, now: now)
            case .downArrow, .leftArrow: model.jump(-big, now: now)
            case .pageUp: model.jump(10, now: now)
            case .pageDown: model.jump(-10, now: now)
            case .home: model.jumpTo(TempoP.bpmMin, now: now)
            case .end: model.jumpTo(TempoP.bpmMax, now: now)
            case .space, .return: model.toggle()
            default: return .ignored
            }
            return .handled
        }
        .accessibilityElement()
        .accessibilityLabel("Tempo in beats per minute")
        .accessibilityValue("\(model.bpm) BPM")
        .accessibilityAdjustableAction { dir in
            switch dir { case .increment: model.jump(1, now: CACurrentMediaTime()); case .decrement: model.jump(-1, now: CACurrentMediaTime()); @unknown default: break }
        }
        .accessibilityAction(named: model.running ? "Stop metronome" : "Start metronome") { model.toggle() }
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

#Preview { TempoView() }
