// Lumen 013 · Resonance — SwiftUI
// Sand settles into the shape of a sound.
//
// Source only: not compiled, not run on a device.
//
// Metal compute, 60_000 particles. Field, ± signs, RMS-normalized mix and 1.2 s
// ease-out switch match resonance.js. AVAudioEngine sine (gain 0.08, 40 ms ramps).
// Positions are in plate coords x,y ∈ [−1, 1]; velocities in coordinate units per
// second; times in seconds unless noted.

import SwiftUI
import MetalKit
import AVFoundation
import UIKit

// MARK: - Parameters (synced with resonance.js)

enum ResonanceP {
    static let bg = Color(red: 0x0B / 255, green: 0x0B / 255, blue: 0x0C / 255)
    static let plate = SIMD3<Float>(0x17, 0x17, 0x1A) / 255
    static let plateHi = Color(red: 0x26 / 255, green: 0x26 / 255, blue: 0x29 / 255)
    static let plateMid = Color(red: 0x17 / 255, green: 0x17 / 255, blue: 0x1A / 255)
    static let plateLo = Color(red: 0x12 / 255, green: 0x12 / 255, blue: 0x15 / 255)
    static let sand = SIMD3<Float>(0xE8, 0xE6, 0xE1) / 255
    static let sandA: Float = 0.85
    static let shadowA: Float = 0.35
    static let label = Color(red: 0x8A / 255, green: 0x87 / 255, blue: 0x80 / 255)
    static let labelSize: CGFloat = 13, labelTracking: CGFloat = 0.08, labelGap: CGFloat = 14
    static let radius: CGFloat = 6
    static let sideMax: CGFloat = 560, sideVh: CGFloat = 0.72, sideVw: CGFloat = 0.86
    static let grainA: CGFloat = 0.03

    static let count: Int = 60_000
    static let sizeMin: Float = 2.0, sizeMax: Float = 3.2, shadowPx: Float = 1.2
    static let force: Float = 0.35, walk: Float = 0.9, walkFloor: Float = 0.10, uBand: Float = 0.085
    static let hopperFrac: Float = 0.05, hopperForce: Float = 0.18, hopperWalk: Float = 0.28
    static let blendWalk: Float = 0.4, glow: Float = 0.10, glowPx: Float = 6, plateWidth: Float = 2
    static let dt: Float = 1 / 120, frameDt: Float = 1 / 60, substeps = 2

    static let modes: [(Float, Float)] = [
        (1, 2), (1, 3), (2, 3), (1, 4), (3, 4), (2, 5), (3, 5), (1, 5)
    ]
    static let signs: [Float] = [-1, 1, -1, 1, -1, 1, -1, 1]
    static let startMode = 2
    static let freqRef: Float = 220, freqDen: Float = 2.236067977 // sqrt(5)

    static let springK: Float = 120, springD: Float = 20
    static let idleSnap: Double = 0.12, idleAuto: Double = 3.0
    static let hold: Double = 2.8, blend: Double = 1.2, enter: Double = 1.2
    static let knockDur: Double = 0.3, knockPeak: Float = 2.2, knockLift: Float = 0.5
    static let soundGain: Float = 0.08, soundRamp: Double = 0.04
    static let fadeDur: Double = 0.3, prerun: Double = 4.0, recSeed: UInt32 = 13
}

// MARK: - Shared helpers

@inline(__always) func switchWeight(_ s: Float) -> Float {
    let t = min(1, max(0, s))
    return 1 - (1 - t) * (1 - t)
}
@inline(__always) func smooth01(_ x: Float) -> Float {
    let t = min(1, max(0, x)); return t * t * (3 - 2 * t)
}
func freqOf(_ n: Float, _ m: Float) -> Float {
    ResonanceP.freqRef * sqrt(n * n + m * m) / ResonanceP.freqDen
}
func field(_ p: SIMD2<Float>, _ n: Float, _ m: Float, _ s: Float) -> Float {
    let pi = Float.pi
    return cos(n * pi * p.x) * cos(m * pi * p.y) + s * cos(m * pi * p.x) * cos(n * pi * p.y)
}
func gradU(_ p: SIMD2<Float>, _ n: Float, _ m: Float, _ s: Float) -> SIMD2<Float> {
    let pi = Float.pi
    let cxn = cos(n * pi * p.x), sxn = sin(n * pi * p.x)
    let cym = cos(m * pi * p.y), sym = sin(m * pi * p.y)
    let cxm = cos(m * pi * p.x), sxm = sin(m * pi * p.x)
    let cyn = cos(n * pi * p.y), syn = sin(n * pi * p.y)
    return SIMD2(
        -n * pi * sxn * cym - s * m * pi * sxm * cyn,
        -m * pi * cxn * sym - s * n * pi * cxm * syn
    )
}
func meanPair(_ n0: Float, _ m0: Float, _ s0: Float, _ n1: Float, _ m1: Float, _ s1: Float) -> Float {
    func I(_ a: Float, _ b: Float) -> Float { a == b ? (a == 0 ? 2 : 1) : 0 }
    return 0.25 * (
        I(n0, n1) * I(m0, m1)
        + s1 * I(n0, m1) * I(m0, n1)
        + s0 * I(m0, n1) * I(n0, m1)
        + s0 * s1 * I(m0, m1) * I(n0, n1)
    )
}
func mixRms(n0: Float, m0: Float, s0: Float, n1: Float, m1: Float, s1: Float, t: Float) -> Float {
    let a2 = meanPair(n0, m0, s0, n0, m0, s0)
    let b2 = meanPair(n1, m1, s1, n1, m1, s1)
    let ab = meanPair(n0, m0, s0, n1, m1, s1)
    let u = 1 - t
    let mix2 = max(0, u * u * a2 + t * t * b2 + 2 * t * u * ab)
    let rmsMix = sqrt(mix2)
    let rmsA = sqrt(max(a2, 1e-8))
    return rmsA / max(rmsMix, 0.35 * rmsA)
}
func pcg(_ v0: UInt32) -> UInt32 {
    var v = v0 &* 747796405 &+ 2891336453
    let s = (v >> 28) &+ 4
    v = ((v >> s) ^ v) &* 277803737
    return ((v >> 22) ^ v)
}
struct Mulberry32 {
    private var a: UInt32
    init(_ seed: UInt32) { a = seed }
    mutating func next() -> Float {
        a = a &+ 0x6D2B79F5
        var t = (a ^ (a >> 15)) &* (1 | a)
        t = (t &+ ((t ^ (t >> 7)) &* (61 | t))) ^ t
        return Float((t ^ (t >> 14))) / 4294967296
    }
}

// MARK: - Metal uniforms (16-byte aligned)

struct ResonanceUniforms {
    var AB: SIMD4<Float> = .zero
    var sign: SIMD2<Float> = .zero
    var blend: Float = 0, flow: Float = 0, norm: Float = 1
    var dt: Float = ResonanceP.dt, knock: Float = 1
    var force: Float = ResonanceP.force, walk: Float = ResonanceP.walk
    var walkFloor: Float = ResonanceP.walkFloor, band: Float = ResonanceP.uBand
    var hopperFrac: Float = ResonanceP.hopperFrac, hopperForce: Float = ResonanceP.hopperForce
    var hopperWalk: Float = ResonanceP.hopperWalk, knockLift: Float = ResonanceP.knockLift
    var plateW: Float = ResonanceP.plateWidth
    var seed: UInt32 = 0, step: UInt32 = 0, count: UInt32 = 0
    var _pad: UInt32 = 0
}

let resonanceMSL = """
#include <metal_stdlib>
using namespace metal;

struct Particle { float4 s; }; // xy, shade, hopper-seed

struct Uniforms {
    float4 AB;
    float2 signv;
    float blend, flow, norm;
    float dt, knock, force, walk, walkFloor, band;
    float hopperFrac, hopperForce, hopperWalk, knockLift, plateW;
    uint seed, step, count, pad;
};

inline uint pcg(uint v){
    v = v * 747796405u + 2891336453u;
    uint s = (v >> 28) + 4u;
    v = ((v >> s) ^ v) * 277803737u;
    return (v >> 22) ^ v;
}

inline float field(float2 p, float n, float m, float s){
    const float PI = 3.141592653589793;
    return cos(n*PI*p.x)*cos(m*PI*p.y) + s * cos(m*PI*p.x)*cos(n*PI*p.y);
}
inline float2 gradU(float2 p, float n, float m, float s){
    const float PI = 3.141592653589793;
    float cxn = cos(n*PI*p.x), sxn = sin(n*PI*p.x);
    float cym = cos(m*PI*p.y), sym = sin(m*PI*p.y);
    float cxm = cos(m*PI*p.x), sxm = sin(m*PI*p.x);
    float cyn = cos(n*PI*p.y), syn = sin(n*PI*p.y);
    return float2(-n*PI*sxn*cym - s*m*PI*sxm*cyn, -m*PI*cxn*sym - s*n*PI*cxm*syn);
}

kernel void updateGrains(
    device Particle *src [[buffer(0)]],
    device Particle *dst [[buffer(1)]],
    constant Uniforms &U [[buffer(2)]],
    uint id [[thread_position_in_grid]]
){
    if (id >= U.count) return;
    float4 s = src[id].s;
    float2 p = s.xy;
    float n0 = U.AB.x, m0 = U.AB.y, n1 = U.AB.z, m1 = U.AB.w;
    float s0 = U.signv.x, s1 = U.signv.y;
    float u0 = field(p, n0, m0, s0);
    float u1 = field(p, n1, m1, s1);
    float2 g0 = gradU(p, n0, m0, s0);
    float2 g1 = gradU(p, n1, m1, s1);
    float uMix = mix(u0, u1, U.blend);
    float2 gMix = mix(g0, g1, U.blend);
    float u = uMix * U.norm;
    float2 g = gMix * U.norm;
    float pull = smoothstep(0.0, U.band, abs(u));
    float hopper = step(1.0 - U.hopperFrac, s.w);
    float pullK = mix(1.0, U.hopperForce, hopper);
    float walkK = mix(1.0, 0.4, U.flow);
    float2 vel = -U.force * (2.0 * u * g) * pull * pullK;
    uint rng = pcg((id + 1u) ^ pcg(U.seed ^ pcg(U.step + 1u)));
    float ang = (float(rng) / 4294967295.0) * 6.28318530718;
    float amp = (U.walk * abs(u) + U.walkFloor) * walkK * U.knock * U.plateW;
    amp += hopper * U.hopperWalk * walkK * U.plateW;
    amp += max(U.knock - 1.0, 0.0) * U.knockLift * U.plateW;
    vel += amp * float2(cos(ang), sin(ang));
    p += vel * U.dt;
    if (abs(p.x) > 1.0 || abs(p.y) > 1.0){
        uint rx = pcg(rng + 17u);
        uint ry = pcg(rx);
        p = float2(float(rx), float(ry)) / 4294967295.0 * 2.0 - 1.0;
    }
    dst[id].s = float4(p, s.zw);
}

struct VOut {
    float4 pos [[position]];
    float  size [[point_size]];
    float  shade;
    float  lit;
};
vertex VOut grainVertex(
    const device Particle *src [[buffer(0)]],
    constant float4 &info [[buffer(1)]], // res.x, res.y, shadow flag, dpr
    uint id [[vertex_id]]
){
    VOut o;
    float4 s = src[id].s;
    float2 p = s.xy;
    float sz = mix(2.0, 3.2, s.z);
    o.shade = s.z;
    o.lit = 1.0 - info.z;
    float2 off = info.z * 1.2 * float2(2.0 / info.x, -2.0 / info.y);
    o.pos = float4(p + off, 0.0, 1.0);
    o.size = max(sz * info.w, 1.0);
    return o;
}
fragment float4 grainFragment(VOut in [[stage_in]], float2 pc [[point_coord]], constant float4 &col [[buffer(2)]]){
    float2 c = pc * 2.0 - 1.0;
    float r2 = dot(c, c);
    if (r2 > 1.0) discard_fragment();
    float r = sqrt(r2);
    float edge = min(1.0, 1.4 / max(in.size, 1.0));
    float a = col.a * (1.0 - smoothstep(1.0 - edge, 1.0, r));
    float z = sqrt(max(0.0, 1.0 - r2));
    float3 N = normalize(float3(c.x, -c.y, z));
    float3 L = normalize(float3(-0.46, 0.62, 0.64));
    float diff = 0.78 + 0.22 * max(dot(N, L), 0.0);
    float spec = pow(max(dot(N, normalize(L + float3(0.0, 0.0, 1.0))), 0.0), 28.0) * 0.20;
    float vary = 0.75 + 0.25 * in.shade;
    float lit = mix(1.0, (diff + spec) * vary, in.lit);
    float3 rgb = col.rgb * lit;
    return float4(rgb * a, a);
}

kernel void blitGlow(
    texture2d<float, access::sample> src [[texture(0)]],
    texture2d<float, access::write>  dst [[texture(1)]],
    constant float4 &glow [[buffer(0)]], // rgb + strength; strength 0 = copy
    uint2 gid [[thread_position_in_grid]]
){
    if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return;
    constexpr sampler smp(address::clamp_to_edge, filter::linear);
    float2 uv = (float2(gid) + 0.5) / float2(dst.get_width(), dst.get_height());
    float4 c = src.sample(smp, uv);
    if (glow.w > 0.0){
        float d = c.a;
        dst.write(float4(glow.xyz * (glow.w * d), glow.w * d), gid);
    } else {
        dst.write(c, gid);
    }
}

// Full-screen triangle. glow.w > 0: density glow; = 0: copy; < 0: raking plate.
struct BlitOut { float4 pos [[position]]; float2 uv; };
vertex BlitOut blitVertex(uint vid [[vertex_id]]) {
    float2 uv = float2((vid << 1) & 2, vid & 2);
    BlitOut o;
    o.pos = float4(uv * float2(2.0, -2.0) + float2(-1.0, 1.0), 0.0, 1.0);
    o.uv = uv;
    return o;
}
fragment float4 blitFragment(
    BlitOut in [[stage_in]],
    texture2d<float> src [[texture(0)]],
    constant float4 &glow [[buffer(0)]]
){
    constexpr sampler smp(address::clamp_to_edge, filter::linear);
    if (glow.w < 0.0){
        // Top-left +6% (#262629), mid #17171A, bottom-right -2% (#121215).
        float t = clamp((in.uv.x + in.uv.y) * 0.5, 0.0, 1.0);
        float3 hi  = float3(0x26, 0x26, 0x29) / 255.0;
        float3 mid = float3(0x17, 0x17, 0x1A) / 255.0;
        float3 lo  = float3(0x12, 0x12, 0x15) / 255.0;
        float3 rgb = t < 0.5 ? mix(hi, mid, t * 2.0) : mix(mid, lo, (t - 0.5) * 2.0);
        return float4(rgb, 1.0);
    }
    float4 c = src.sample(smp, in.uv);
    if (glow.w > 0.0){
        float d = c.a;
        return float4(glow.xyz * (glow.w * d), glow.w * d);
    }
    return c;
}
"""

// MARK: - Sine (AVAudioEngine)

final class ResonanceTone {
    private let engine = AVAudioEngine()
    private var src: AVAudioSourceNode?
    private var freq: Double = 355
    private var gain: Double = 0
    private var target: Double = 0
    private var phase: Double = 0
    private var started = false
    private let ramp = ResonanceP.soundRamp

    init() {
        let node = AVAudioSourceNode { [weak self] _, _, frameCount, abl -> OSStatus in
            guard let self = self else { return noErr }
            let buf = UnsafeMutableAudioBufferListPointer(abl)
            let n = Int(frameCount)
            let sr = 44_100.0
            let rampN = self.ramp * sr
            for i in 0..<n {
                if abs(self.gain - self.target) > 1e-6 {
                    let step = (self.target - self.gain) / max(rampN, 1)
                    self.gain += step
                    if (self.target - self.gain).sign != step.sign { self.gain = self.target }
                }
                let sample = Float(sin(self.phase * 2 * Double.pi) * self.gain)
                self.phase += self.freq / sr
                if self.phase >= 1 { self.phase -= 1 }
                for b in buf {
                    let p = b.mData!.assumingMemoryBound(to: Float.self)
                    p[i] = sample
                }
            }
            return noErr
        }
        src = node
        engine.attach(node)
        let fmt = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 1)!
        engine.connect(node, to: engine.mainMixerNode, format: fmt)
    }

    func set(on: Bool, hz: Double) {
        freq = hz
        target = on ? Double(ResonanceP.soundGain) : 0
        if on && !started {
            do { try engine.start(); started = true } catch { }
        }
    }

    func stop() {
        target = 0
        engine.stop()
        started = false
    }
}

// MARK: - Simulator / Metal renderer

final class ResonanceRenderer: NSObject, MTKViewDelegate {
    let device: MTLDevice
    let queue: MTLCommandQueue
    var updatePSO: MTLComputePipelineState!
    var glowPSO: MTLComputePipelineState!
    var renderPSO: MTLRenderPipelineState!
    var blitPSO: MTLRenderPipelineState!
    var bufA: MTLBuffer!
    var bufB: MTLBuffer!
    var sceneTex: MTLTexture!
    var glowTex: MTLTexture!
    var readA = true

    var seed: UInt32
    var count = ResonanceP.count
    var stepCount: UInt32 = 0
    var simT: Double = 0
    var index: Float = Float(ResonanceP.startMode)
    var indexV: Float = 0
    var modeA = ResonanceP.startMode, modeB = ResonanceP.startMode
    var blend: Float = 0
    var pointerU: Float = 0.5
    var hasPointer = false, snapping = false
    var snapTarget: Float = Float(ResonanceP.startMode)
    var lastMoveT: Double = -1e9, lastInputT: Double = -1e9
    var knockT: Double = -1e9
    var entered = false, enterT: Double = 0
    var autoPhase: Double = 0, autoBlending = false, autoDir = 1
    var soundOn = false
    var reduced = false
    var fadeFrom: Float = 0, fading = false, fadeT: Double = 0
    var hz: Float = freqOf(2, 3)
    var sidePx: Float = 1
    let tone = ResonanceTone()

    init?(view: MTKView, seed: UInt32, reduced: Bool) {
        guard let dev = view.device ?? MTLCreateSystemDefaultDevice(),
              let q = dev.makeCommandQueue() else { return nil }
        device = dev
        queue = q
        self.seed = seed
        self.reduced = reduced
        super.init()
        view.device = dev
        view.colorPixelFormat = .bgra8Unorm
        view.isOpaque = false
        view.clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        view.delegate = self
        do {
            let lib = try dev.makeLibrary(source: resonanceMSL, options: nil)
            updatePSO = try dev.makeComputePipelineState(function: lib.makeFunction(name: "updateGrains")!)
            glowPSO = try dev.makeComputePipelineState(function: lib.makeFunction(name: "blitGlow")!)
            func premul(_ d: MTLRenderPipelineDescriptor) {
                d.colorAttachments[0].pixelFormat = .bgra8Unorm
                d.colorAttachments[0].isBlendingEnabled = true
                d.colorAttachments[0].sourceRGBBlendFactor = .one
                d.colorAttachments[0].destinationRGBBlendFactor = .oneMinusSourceAlpha
                d.colorAttachments[0].sourceAlphaBlendFactor = .one
                d.colorAttachments[0].destinationAlphaBlendFactor = .oneMinusSourceAlpha
            }
            let vd = MTLRenderPipelineDescriptor()
            vd.vertexFunction = lib.makeFunction(name: "grainVertex")
            vd.fragmentFunction = lib.makeFunction(name: "grainFragment")
            premul(vd)
            renderPSO = try dev.makeRenderPipelineState(descriptor: vd)
            let bd = MTLRenderPipelineDescriptor()
            bd.vertexFunction = lib.makeFunction(name: "blitVertex")
            bd.fragmentFunction = lib.makeFunction(name: "blitFragment")
            premul(bd)
            blitPSO = try dev.makeRenderPipelineState(descriptor: bd)
        } catch { return nil }
        allocParticles()
        if reduced {
            prerun(ResonanceP.prerun)
        } else {
            prerun(0)
        }
    }

    func allocParticles() {
        var rng = Mulberry32(seed)
        var data = [SIMD4<Float>](repeating: .zero, count: count)
        for i in 0..<count {
            data[i] = SIMD4(rng.next() * 2 - 1, rng.next() * 2 - 1, rng.next(), rng.next())
        }
        let len = count * MemoryLayout<SIMD4<Float>>.stride
        bufA = device.makeBuffer(bytes: data, length: len, options: .storageModeShared)
        bufB = device.makeBuffer(length: len, options: .storageModeShared)
        readA = true
        modeA = ResonanceP.startMode
        modeB = ResonanceP.startMode
        blend = 0
        index = Float(ResonanceP.startMode)
    }

    func prerun(_ seconds: Double) {
        let n = Int((seconds / Double(ResonanceP.dt)).rounded())
        modeA = ResonanceP.startMode
        modeB = ResonanceP.startMode
        blend = 0
        for _ in 0..<n { substep() }
    }

    func knockAmp(_ t: Double) -> Float {
        let u = Float((t - knockT) / ResonanceP.knockDur)
        if u < 0 || u >= 1 { return 1 }
        return 1 + (ResonanceP.knockPeak - 1) * 4 * u * (1 - u)
    }

    func setMixFromIndex(_ i: Float) {
        let n = Float(ResonanceP.modes.count - 1)
        let c = min(n, max(0, i))
        let i0 = Int(floor(c))
        modeA = i0
        modeB = min(ResonanceP.modes.count - 1, i0 + 1)
        blend = c - Float(i0)
    }

    func substep() {
        var U = ResonanceUniforms()
        let a = ResonanceP.modes[modeA], b = ResonanceP.modes[modeB]
        U.AB = SIMD4(a.0, a.1, b.0, b.1)
        U.sign = SIMD2(ResonanceP.signs[modeA], ResonanceP.signs[modeB])
        U.blend = blend
        U.flow = (modeA != modeB && blend > 0 && blend < 1) ? 1 : 0
        U.norm = mixRms(n0: a.0, m0: a.1, s0: U.sign.x, n1: b.0, m1: b.1, s1: U.sign.y, t: blend)
        U.dt = ResonanceP.dt
        U.knock = knockAmp(simT)
        U.seed = seed
        U.step = stepCount
        U.count = UInt32(count)
        guard let cmd = queue.makeCommandBuffer(),
              let enc = cmd.makeComputeCommandEncoder() else { return }
        enc.setComputePipelineState(updatePSO)
        enc.setBuffer(readA ? bufA : bufB, offset: 0, index: 0)
        enc.setBuffer(readA ? bufB : bufA, offset: 0, index: 1)
        enc.setBytes(&U, length: MemoryLayout<ResonanceUniforms>.stride, index: 2)
        let tgs = min(updatePSO.maxTotalThreadsPerThreadgroup, 256)
        enc.dispatchThreads(MTLSize(width: count, height: 1, depth: 1),
                            threadsPerThreadgroup: MTLSize(width: tgs, height: 1, depth: 1))
        enc.endEncoding()
        cmd.commit()
        readA.toggle()
        stepCount += 1
        simT += Double(ResonanceP.dt)
    }

    func advanceControl(_ dt: Double) {
        if reduced { return }
        if hasPointer || snapping {
            let raw = pointerU * Float(ResonanceP.modes.count - 1)
            if hasPointer && simT - lastMoveT >= ResonanceP.idleSnap {
                snapping = true
                snapTarget = raw.rounded()
                hasPointer = false
            }
            let target = hasPointer ? raw : snapTarget
            let acc = -ResonanceP.springK * (index - target) - ResonanceP.springD * indexV
            indexV += acc * Float(dt)
            index += indexV * Float(dt)
            if !hasPointer && abs(index - snapTarget) < 0.001 && abs(indexV) < 0.001 {
                index = snapTarget; indexV = 0; snapping = false
            }
            setMixFromIndex(index)
            return
        }
        if simT - lastInputT < ResonanceP.idleAuto && lastInputT > 0 {
            setMixFromIndex(index)
            return
        }
        if !entered {
            enterT += dt
            modeA = ResonanceP.startMode; modeB = modeA; blend = 0
            index = Float(ResonanceP.startMode)
            if enterT >= ResonanceP.enter { entered = true; autoPhase = 0; autoBlending = false }
            return
        }
        autoPhase += dt
        if !autoBlending {
            if autoPhase >= ResonanceP.hold {
                autoBlending = true
                autoPhase = 0
                let cur = Int(index.rounded())
                var next = cur + autoDir
                if next < 0 || next > ResonanceP.modes.count - 1 {
                    autoDir *= -1
                    next = cur + autoDir
                }
                snapTarget = Float(next)
                index = Float(cur)
            } else {
                setMixFromIndex(index.rounded())
            }
        }
        if autoBlending {
            let t = switchWeight(Float(min(1, autoPhase / ResonanceP.blend)))
            let cur = index.rounded()
            index = cur + (snapTarget - cur) * t
            setMixFromIndex(index)
            if t >= 1 {
                index = snapTarget
                autoBlending = false
                autoPhase = 0
                setMixFromIndex(index)
            }
        }
    }

    func move(u: Float, isPress: Bool) {
        if reduced { return }
        pointerU = min(1, max(0, u))
        lastMoveT = simT
        lastInputT = simT
        hasPointer = true
        snapping = false
        if isPress { knockT = simT }
    }

    func releasePointer() { lastMoveT = simT - ResonanceP.idleSnap }

    func toggleSound() {
        soundOn.toggle()
        tone.set(on: soundOn, hz: Double(hz))
    }

    func ensureTargets(_ w: Int, _ h: Int) {
        if sceneTex != nil && sceneTex.width == w && sceneTex.height == h { return }
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: w, height: h, mipmapped: false)
        d.usage = [.shaderRead, .shaderWrite, .renderTarget]
        sceneTex = device.makeTexture(descriptor: d)
        let gw = max(1, Int((Float(w) / ResonanceP.glowPx).rounded()))
        let gh = max(1, Int((Float(h) / ResonanceP.glowPx).rounded()))
        let g = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: gw, height: gh, mipmapped: false)
        g.usage = [.shaderRead, .shaderWrite]
        glowTex = device.makeTexture(descriptor: g)
    }

    func draw(in view: MTKView) {
        advanceControl(Double(ResonanceP.frameDt))
        if !reduced {
            for _ in 0..<ResonanceP.substeps { substep() }
        }
        let a = ResonanceP.modes[modeA], b = ResonanceP.modes[modeB]
        hz = freqOf(a.0, a.1) * (1 - blend) + freqOf(b.0, b.1) * blend
        tone.set(on: soundOn, hz: Double(hz))

        let w = Int(view.drawableSize.width), h = Int(view.drawableSize.height)
        guard w > 0, h > 0 else { return }
        ensureTargets(w, h)
        guard let cmd = queue.makeCommandBuffer() else { return }

        // Sand + contact shadow into sceneTex (premultiplied).
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = sceneTex
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].storeAction = .store
        pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        if let enc = cmd.makeRenderCommandEncoder(descriptor: pass) {
            enc.setRenderPipelineState(renderPSO)
            enc.setVertexBuffer(readA ? bufA : bufB, offset: 0, index: 0)
            var shadow: SIMD4<Float> = [Float(w), Float(h), 1, view.contentScaleFactor.isZero ? 2 : Float(view.contentScaleFactor)]
            var shadowCol = SIMD4<Float>(0, 0, 0, ResonanceP.shadowA)
            enc.setVertexBytes(&shadow, length: 16, index: 1)
            enc.setFragmentBytes(&shadowCol, length: 16, index: 2)
            enc.drawPrimitives(type: .point, vertexStart: 0, vertexCount: count)
            var sand: SIMD4<Float> = [Float(w), Float(h), 0, view.contentScaleFactor.isZero ? 2 : Float(view.contentScaleFactor)]
            var sandCol = SIMD4<Float>(ResonanceP.sand.x, ResonanceP.sand.y, ResonanceP.sand.z, ResonanceP.sandA)
            enc.setVertexBytes(&sand, length: 16, index: 1)
            enc.setFragmentBytes(&sandCol, length: 16, index: 2)
            enc.drawPrimitives(type: .point, vertexStart: 0, vertexCount: count)
            enc.endEncoding()
        }

        // downsample + glow, then composite to drawable
        if let enc = cmd.makeComputeCommandEncoder() {
            enc.setComputePipelineState(glowPSO)
            enc.setTexture(sceneTex, index: 0)
            enc.setTexture(glowTex, index: 1)
            var copy = SIMD4<Float>(1, 1, 1, 0)
            enc.setBytes(&copy, length: 16, index: 0)
            let tw = Int(glowTex.width), th = Int(glowTex.height)
            enc.dispatchThreads(MTLSize(width: tw, height: th, depth: 1),
                                threadsPerThreadgroup: MTLSize(width: 16, height: 16, depth: 1))
            enc.endEncoding()
        }
        // Composite onto the drawable, same order as the web canvas over the plate:
        // raking gradient, then #E8E6E1 glow at 0.10 from the ~6px density, then the
        // sharp scene (contact shadow + grains).
        guard let drawable = view.currentDrawable,
              let rpd = view.currentRenderPassDescriptor else { cmd.commit(); return }
        rpd.colorAttachments[0].loadAction = .clear
        rpd.colorAttachments[0].storeAction = .store
        rpd.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        guard let enc = cmd.makeRenderCommandEncoder(descriptor: rpd) else { cmd.commit(); return }
        enc.setRenderPipelineState(blitPSO)
        enc.setFragmentTexture(sceneTex, index: 0)
        var plateFlag = SIMD4<Float>(0, 0, 0, -1)
        enc.setFragmentBytes(&plateFlag, length: 16, index: 0)
        enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        enc.setFragmentTexture(glowTex, index: 0)
        var glowCol = SIMD4<Float>(ResonanceP.sand.x, ResonanceP.sand.y, ResonanceP.sand.z, ResonanceP.glow)
        enc.setFragmentBytes(&glowCol, length: 16, index: 0)
        enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        enc.setFragmentTexture(sceneTex, index: 0)
        var copy = SIMD4<Float>(1, 1, 1, 0)
        enc.setFragmentBytes(&copy, length: 16, index: 0)
        enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        enc.endEncoding()
        cmd.present(drawable)
        cmd.commit()
    }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {
        sidePx = Float(min(size.width, size.height))
    }

    func teardown() { tone.stop() }
}

// MARK: - Plate + labels

struct ResonanceView: View {
    var seed: UInt32 = ResonanceP.recSeed
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var hzText = "355 Hz"
    @State private var soundOn = false
    @State private var renderer: ResonanceRenderer?

    var body: some View {
        GeometryReader { geo in
            let side = min(ResonanceP.sideMax, min(geo.size.height * ResonanceP.sideVh, geo.size.width * ResonanceP.sideVw))
            ZStack {
                ResonanceP.bg
                VStack(spacing: ResonanceP.labelGap) {
                    HStack {
                        Text("LUMEN")
                            .font(.custom("JetBrainsMono-Regular", size: ResonanceP.labelSize))
                            .tracking(ResonanceP.labelSize * ResonanceP.labelTracking)
                            .foregroundStyle(ResonanceP.label)
                        Spacer()
                    }
                    .frame(width: side)
                    ZStack {
                        RoundedRectangle(cornerRadius: ResonanceP.radius, style: .continuous)
                            .fill(LinearGradient(colors: [ResonanceP.plateHi, ResonanceP.plateMid, ResonanceP.plateLo],
                                                 startPoint: .topLeading, endPoint: .bottomTrailing))
                        ResonanceMetalView(seed: seed, reduced: reduceMotion, hz: $hzText, soundOn: $soundOn, renderer: $renderer)
                            .clipShape(RoundedRectangle(cornerRadius: ResonanceP.radius, style: .continuous))
                    }
                    .frame(width: side, height: side)
                    HStack {
                        Text("Resonance")
                            .font(.custom("JetBrainsMono-Regular", size: ResonanceP.labelSize))
                            .tracking(ResonanceP.labelSize * ResonanceP.labelTracking)
                            .foregroundStyle(ResonanceP.label)
                        Spacer()
                        Text(hzText)
                            .font(.custom("JetBrainsMono-Regular", size: ResonanceP.labelSize))
                            .tracking(ResonanceP.labelSize * ResonanceP.labelTracking)
                            .foregroundStyle(ResonanceP.label)
                            .monospacedDigit()
                    }
                    .frame(width: side)
                    .overlay(alignment: .topTrailing) {
                        Button(soundOn ? "Sound on" : "Sound off") {
                            renderer?.toggleSound()
                            soundOn.toggle()
                        }
                        .font(.custom("JetBrainsMono-Regular", size: ResonanceP.labelSize))
                        .foregroundStyle(ResonanceP.label)
                        .buttonStyle(.plain)
                        .offset(y: -(ResonanceP.labelGap + ResonanceP.labelSize))
                    }
                }
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .background(ResonanceP.bg)
        .onDisappear { renderer?.teardown() }
    }
}

struct ResonanceMetalView: UIViewRepresentable {
    var seed: UInt32
    var reduced: Bool
    @Binding var hz: String
    @Binding var soundOn: Bool
    @Binding var renderer: ResonanceRenderer?

    func makeUIView(context: Context) -> MTKView {
        let v = MTKView()
        v.isPaused = false
        v.enableSetNeedsDisplay = false
        v.preferredFramesPerSecond = 60
        v.isOpaque = false
        v.backgroundColor = .clear
        v.isMultipleTouchEnabled = false
        let r = ResonanceRenderer(view: v, seed: seed, reduced: reduced)
        renderer = r
        context.coordinator.renderer = r
        context.coordinator.hz = $hz
        let pan = UIPanGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.pan(_:)))
        let press = UILongPressGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.press(_:)))
        press.minimumPressDuration = 0
        v.addGestureRecognizer(pan)
        v.addGestureRecognizer(press)
        context.coordinator.timer = Timer.scheduledTimer(withTimeInterval: 1 / 15, repeats: true) { _ in
            if let hzv = r?.hz { hz.wrappedValue = "\(Int(hzv.rounded())) Hz" }
        }
        return v
    }

    func updateUIView(_ uiView: MTKView, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator() }

    final class Coordinator: NSObject {
        var renderer: ResonanceRenderer?
        var hz: Binding<String> = .constant("355 Hz")
        var timer: Timer?
        func loc(_ g: UIGestureRecognizer, in v: UIView) -> Float {
            let p = g.location(in: v)
            return Float(v.bounds.width == 0 ? 0.5 : p.x / v.bounds.width)
        }
        @objc func pan(_ g: UIPanGestureRecognizer) {
            guard let v = g.view else { return }
            if g.state == .ended || g.state == .cancelled { renderer?.releasePointer(); return }
            renderer?.move(u: loc(g, in: v), isPress: false)
        }
        @objc func press(_ g: UILongPressGestureRecognizer) {
            guard let v = g.view else { return }
            if g.state == .began { renderer?.move(u: loc(g, in: v), isPress: true) }
            else if g.state == .changed { renderer?.move(u: loc(g, in: v), isPress: false) }
            else { renderer?.releasePointer() }
        }
        deinit { timer?.invalidate() }
    }
}
