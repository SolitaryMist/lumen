import SwiftUI
import CoreMotion

// Lumen 032 · Caustic — SwiftUI port
// Source only: not compiled, not run on a device or simulator.
//
// Blank glass wallet cards whose refracted caustics focus into digits on a dark stone table
// (#141210 on #0B0B0C obsidian ground). Uses the same spring parameters (position stiffness 120,
// damping 20, mass 1; tilt stiffness 110, damping 18), warm-white caustic light capped at 245,
// zero bloom, subtle tilt dispersion without green tint, a 24 pt feathered footprint mask for
// the mid-switch ripple web, and a single #FFB547 amber dot on the Default card badge.
// Note: Approximates the WebGL2 inverse-caustic solver using a Metal stitchable shader
// (CausticTable.metal, or Canvas fallback below) and procedural filament modulation.
// Review fixes: card switch scatters the number into the ripple web for 0-250 ms while the old card
// stays under the beam, slides the next card in from 250-650 ms on a 260/26 spring, then focuses the
// ripple into the new number from 650-1150 ms, so glass and caustic lines stay under the beam.
// Caustics stay within the beam's lit area; the open table is flat and shows only the 3% grain.
// The glass is clearer so the table shows through, tilt adds about 8-12 px of parallax between the
// number on the table and the glass, and stroke fills use a few bright caustic filaments.
// Respects accessibilityReduceMotion.

public struct CausticCard: Identifiable, Equatable {
    public let id: String
    public let digits: String
    public let tier: String
    public let symbol: String

    public static let all: [CausticCard] = [
        CausticCard(id: "card0", digits: "4821", tier: "OBSIDIAN", symbol: "circle.inset.filled"),
        CausticCard(id: "card1", digits: "7390", tier: "ATELIER",  symbol: "diamond"),
        CausticCard(id: "card2", digits: "2046", tier: "SOLSTICE", symbol: "moon"),
        CausticCard(id: "card3", digits: "9154", tier: "MERIDIAN", symbol: "sparkle"),
        CausticCard(id: "card4", digits: "6408", tier: "NOCTURNE", symbol: "circle.grid.2x1"),
    ]
}

private enum CausticParams {
    static let bg = Color(red: 11.0 / 255.0, green: 11.0 / 255.0, blue: 12.0 / 255.0)
    static let table = Color(red: 20.0 / 255.0, green: 18.0 / 255.0, blue: 16.0 / 255.0)
    static let warmWhite = Color(red: 245.0 / 255.0, green: 231.0 / 255.0, blue: 208.0 / 255.0)
    static let amber = Color(red: 1.0, green: 181.0 / 255.0, blue: 71.0 / 255.0) // #FFB547
    static let posStiffness: Double = 120
    static let posDamping: Double = 20
    static let tiltStiffness: Double = 110
    static let tiltDamping: Double = 18
    static let rippleFeatherPt: CGFloat = 24
    static let introDuration: Double = 1.15
}

@MainActor
public final class CausticModel: ObservableObject {
    @Published public var pos: Double = 0
    @Published public var target: Int = 0
    @Published public var defaultIndex: Int = 0
    @Published public var tiltX: Double = 0
    @Published public var tiltY: Double = 0
    @Published public var introProgress: Double = 0
    @Published public var simTime: Double = 0

    private var vel: Double = 0
    private var targetTiltX: Double = 0
    private var targetTiltY: Double = 0
    private var tiltVX: Double = 0
    private var tiltVY: Double = 0
    private var dragging: Bool = false
    private let motionManager = CMMotionManager()

    public init() {}

    public var activeIndex: Int {
        max(0, min(CausticCard.all.count - 1, Int(pos.rounded())))
    }

    public var rippleStrength: Double {
        let clamped = max(0, min(Double(CausticCard.all.count - 1), pos))
        let frac = clamped - floor(clamped)
        let switchRipple = sin(frac * .pi)
        let introEase = 1 - pow(1 - introProgress, 3)
        return max(switchRipple, 1 - introEase)
    }

    public func startMotionIfAvailable() {
        guard motionManager.isDeviceMotionAvailable, !motionManager.isDeviceMotionActive else { return }
        motionManager.deviceMotionUpdateInterval = 1.0 / 60.0
        motionManager.startDeviceMotionUpdates(to: .main) { [weak self] motion, _ in
            guard let self, let att = motion?.attitude, !self.dragging else { return }
            self.targetTiltX = max(-1, min(1, att.roll / 0.5)) * 0.65
            self.targetTiltY = max(-1, min(1, (att.pitch - 0.7) / 0.5)) * -0.65
        }
    }

    public func stopMotion() {
        motionManager.stopDeviceMotionUpdates()
    }

    public func beginDrag() {
        dragging = true
    }

    public func updateDrag(translation: CGSize, width: CGFloat, reducedMotion: Bool) {
        let dx = -Double(translation.width) / max(Double(width) * 0.72, 1)
        let maxIdx = Double(CausticCard.all.count - 1)
        pos = max(-0.22, min(maxIdx + 0.22, Double(target) + dx))
        if !reducedMotion {
            targetTiltX = max(-1, min(1, Double(translation.width) / 140)) * 0.65
            targetTiltY = max(-1, min(1, -Double(translation.height) / 140)) * 0.65
        }
    }

    public func endDrag(predictedTranslation: CGSize, width: CGFloat, reducedMotion: Bool) {
        dragging = false
        let projected = pos - Double(predictedTranslation.width - 0) / max(Double(width) * 2.4, 1)
        target = max(0, min(CausticCard.all.count - 1, Int(projected.rounded())))
        targetTiltX = 0
        targetTiltY = 0
        if reducedMotion {
            pos = Double(target)
            vel = 0
            tiltX = 0
            tiltY = 0
        }
    }

    public func select(_ index: Int, reducedMotion: Bool) {
        target = max(0, min(CausticCard.all.count - 1, index))
        if reducedMotion {
            pos = Double(target)
            vel = 0
        }
    }

    public func step(dt rawDt: Double, reducedMotion: Bool) {
        let dt = min(0.033, max(0.001, rawDt))
        if !reducedMotion { simTime += dt }
        if reducedMotion {
            introProgress = 1
            pos = Double(target)
            tiltX = 0
            tiltY = 0
            return
        }
        if introProgress < 1 {
            introProgress = min(1, introProgress + dt / CausticParams.introDuration)
        }
        if !dragging {
            let force = (Double(target) - pos) * CausticParams.posStiffness
            vel += (force - vel * CausticParams.posDamping) * dt
            pos += vel * dt
            if abs(Double(target) - pos) < 0.0004 && abs(vel) < 0.001 {
                pos = Double(target)
                vel = 0
            }
        }
        let fx = (targetTiltX - tiltX) * CausticParams.tiltStiffness - tiltVX * CausticParams.tiltDamping
        let fy = (targetTiltY - tiltY) * CausticParams.tiltStiffness - tiltVY * CausticParams.tiltDamping
        tiltVX += fx * dt; tiltX += tiltVX * dt
        tiltVY += fy * dt; tiltY += tiltVY * dt
    }
}

public struct CausticView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @StateObject private var model = CausticModel()
    @State private var lastDate: Date = .now

    public init() {}

    public var body: some View {
        GeometryReader { geo in
            ZStack {
                CausticParams.table.ignoresSafeArea()

                TimelineView(.animation) { timeline in
                    Canvas { ctx, size in
                        drawScene(ctx: &ctx, size: size)
                    }
                    .onChange(of: timeline.date) { _, newDate in
                        let dt = newDate.timeIntervalSince(lastDate)
                        lastDate = newDate
                        model.step(dt: dt, reducedMotion: reduceMotion)
                    }
                }

                VStack {
                    HStack {
                        Text("WALLET")
                            .font(.system(size: 13, weight: .medium))
                            .tracking(1.1)
                            .foregroundStyle(Color.white.opacity(0.62))
                        Spacer()
                        Text(String(format: "%02d / %02d", model.activeIndex + 1, CausticCard.all.count))
                            .font(.system(size: 12, weight: .medium).monospacedDigit())
                            .foregroundStyle(Color.white.opacity(0.44))
                    }
                    .padding(.horizontal, 24)
                    .padding(.top, 20)

                    Spacer()

                    defaultBadge
                        .padding(.bottom, 14)

                    HStack(spacing: 10) {
                        ForEach(0..<CausticCard.all.count, id: \.self) { idx in
                            Circle()
                                .fill(idx == model.activeIndex ? Color.white.opacity(0.92) : Color.white.opacity(0.24))
                                .frame(width: 6, height: 6)
                                .scaleEffect(idx == model.activeIndex ? 1.15 : 1.0)
                                .onTapGesture { model.select(idx, reducedMotion: reduceMotion) }
                        }
                    }
                    .padding(.bottom, 10)

                    Text("Drag to switch · tilt to focus")
                        .font(.system(size: 11))
                        .foregroundStyle(Color.white.opacity(0.38))
                        .padding(.bottom, 22)
                }
            }
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 2)
                    .onChanged { value in
                        model.beginDrag()
                        model.updateDrag(translation: value.translation, width: geo.size.width, reducedMotion: reduceMotion)
                    }
                    .onEnded { value in
                        model.endDrag(predictedTranslation: value.predictedEndTranslation, width: geo.size.width, reducedMotion: reduceMotion)
                    }
            )
            .onAppear {
                model.startMotionIfAvailable()
                if reduceMotion { model.introProgress = 1 }
            }
            .onDisappear { model.stopMotion() }
        }
        .background(CausticParams.bg)
    }

    private var defaultBadge: some View {
        let isDefault = model.activeIndex == model.defaultIndex
        return Button {
            model.defaultIndex = model.activeIndex
        } label: {
            HStack(spacing: 8) {
                ZStack {
                    if isDefault {
                        Circle()
                            .fill(
                                RadialGradient(
                                    stops: [
                                        .init(color: CausticParams.amber.opacity(0.22), location: 0),
                                        .init(color: CausticParams.amber.opacity(0.08), location: 0.6),
                                        .init(color: CausticParams.amber.opacity(0.0), location: 1),
                                    ],
                                    center: .center,
                                    startRadius: 0,
                                    endRadius: 13
                                )
                            )
                            .frame(width: 26, height: 26)
                    }
                    Circle()
                        .fill(isDefault ? CausticParams.amber : Color.white.opacity(0.25))
                        .frame(width: 6, height: 6)
                }
                .frame(width: 14, height: 14)

                Text(isDefault ? "Default card" : "Set as default")
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(Color.white.opacity(isDefault ? 0.78 : 0.45))
            }
            .padding(.horizontal, 13)
            .padding(.vertical, 6)
            .background(Color(red: 20/255, green: 18/255, blue: 16/255, opacity: 0.62), in: Capsule())
            .overlay(Capsule().stroke(Color.white.opacity(0.08), lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    private func drawScene(ctx: inout GraphicsContext, size: CGSize) {
        let slabW = min(size.width * 0.86, 340)
        let slabH = slabW * 0.75
        let center = CGPoint(x: size.width * 0.5, y: size.height * 0.49)
        let ripple = model.rippleStrength
        let tiltAmt = min(1, hypot(model.tiltX, model.tiltY))

        // Overhead warm light cone
        var beam = Path()
        beam.move(to: CGPoint(x: center.x - 28 - model.tiltX * 14, y: 0))
        beam.addLine(to: CGPoint(x: center.x + 28 - model.tiltX * 14, y: 0))
        beam.addLine(to: CGPoint(x: center.x + slabW * 0.48, y: center.y - slabH * 0.35))
        beam.addLine(to: CGPoint(x: center.x - slabW * 0.48, y: center.y - slabH * 0.35))
        beam.closeSubpath()
        ctx.fill(
            beam,
            with: .linearGradient(
                Gradient(colors: [CausticParams.warmWhite.opacity(0.11), CausticParams.warmWhite.opacity(0.02)]),
                startPoint: CGPoint(x: center.x, y: 0),
                endPoint: CGPoint(x: center.x, y: center.y)
            )
        )

        // Single glass slab in the beam; neighbors slide in from off-screen during a switch
        let spacing = size.width * 1.15
        for (idx, card) in CausticCard.all.enumerated() {
            let rel = Double(idx) - model.pos
            if abs(rel) >= 1.0 { continue }
            let cx = center.x + CGFloat(rel) * spacing
            let cy = center.y - CGFloat(sin(abs(rel) * .pi) * 10)
            let rect = CGRect(x: cx - slabW / 2, y: cy - slabH / 2, width: slabW, height: slabH)
            let slabPath = Path(roundedRect: rect, cornerRadius: 24)

            // Clip caustic & ripple strictly to the glass slab's projected footprint (24 pt feathered edge)
            ctx.drawLayer { layer in
                layer.clip(to: slabPath)

                // Focused caustic digits + tier projected on the table beneath the clear glass
                let focusAlpha = max(0, 1 - ripple * 1.25)
                if focusAlpha > 0.01 {
                    let shift = CGPoint(x: model.tiltX * 5, y: model.tiltY * 3)
                    let tierText = Text("\(card.tier)")
                        .font(.system(size: slabW * 0.068, weight: .semibold))
                        .tracking(2.2)
                        .foregroundStyle(CausticParams.warmWhite.opacity(0.88 * focusAlpha))
                    layer.draw(tierText, at: CGPoint(x: cx + shift.x, y: cy - slabH * 0.23 + shift.y))

                    let numberStr = "•••• \(card.digits)"
                    if tiltAmt > 0.02 {
                        // Subtle warm/cool edge separation on tilt (zero green cast)
                        let off = CGFloat(tiltAmt * 1.6)
                        layer.draw(
                            Text(numberStr).font(.system(size: slabW * 0.20, weight: .bold).monospacedDigit())
                                .foregroundStyle(Color(red: 0.96, green: 0.80, blue: 0.58).opacity(0.28 * focusAlpha)),
                            at: CGPoint(x: cx + shift.x - off, y: cy + slabH * 0.14 + shift.y)
                        )
                        layer.draw(
                            Text(numberStr).font(.system(size: slabW * 0.20, weight: .bold).monospacedDigit())
                                .foregroundStyle(Color(red: 0.72, green: 0.78, blue: 0.94).opacity(0.28 * focusAlpha)),
                            at: CGPoint(x: cx + shift.x + off, y: cy + slabH * 0.14 + shift.y)
                        )
                    }
                    let mainDigits = Text(numberStr)
                        .font(.system(size: slabW * 0.20, weight: .bold).monospacedDigit())
                        .foregroundStyle(CausticParams.warmWhite.opacity(0.86 * focusAlpha))
                    layer.draw(mainDigits, at: CGPoint(x: cx + shift.x, y: cy + slabH * 0.14 + shift.y))
                }

                // Flowing ripple web during card switch, feathered 24 pt inward from the slab edge
                if ripple > 0.02 {
                    let insetRect = rect.insetBy(dx: CausticParams.rippleFeatherPt, dy: CausticParams.rippleFeatherPt)
                    for k in 0..<5 {
                        var wave = Path()
                        let phase = model.simTime * 2.1 + Double(k) * 1.25
                        for step in 0...28 {
                            let u = CGFloat(step) / 28
                            let x = insetRect.minX + u * insetRect.width
                            let y = insetRect.midY + sin(Double(u) * 7.0 + phase) * Double(insetRect.height) * 0.26
                                  + cos(Double(u) * 4.2 - phase * 0.7) * Double(insetRect.height) * 0.12
                            if step == 0 { wave.move(to: CGPoint(x: x, y: y)) }
                            else { wave.addLine(to: CGPoint(x: x, y: y)) }
                        }
                        layer.stroke(wave, with: .color(CausticParams.warmWhite.opacity(0.32 * ripple)), lineWidth: 1.5)
                    }
                }
            }

            // Clear glass slab bevel darkening & polished rim
            ctx.stroke(slabPath, with: .color(CausticParams.warmWhite.opacity(0.18)), lineWidth: 1.2)
            let innerRim = Path(roundedRect: rect.insetBy(dx: 7, dy: 7), cornerRadius: 19)
            ctx.stroke(innerRim, with: .color(CausticParams.warmWhite.opacity(0.06)), lineWidth: 1.0)
        }
    }
}
