import SwiftUI

// Lumen 027 · Drop — SwiftUI port
// Source only: not compiled, not run on a device or simulator.
//
// Matches the 027 polish spec:
// - Dark frosted audio control card (#12141A, 1px white 8% border, radius 28)
// - Header: AMBIENT MIX + live tabular percentage (00%–100%)
// - Follow & release spring: response 0.40, dampingFraction 0.78
// - Single accent (#FFB547) active hairline directly beneath the drop
// - Soft warm-white 135° caustic spot + 2px inner-rim bright meniscus
// - Respects accessibilityReduceMotion (disables directional stretch)

public struct DropView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var value: Double = 63
    @State private var stretch: Double = 0
    @State private var lastX: CGFloat?

    private let cardBg = Color(red: 0.071, green: 0.078, blue: 0.102)
    private let grooveBg = Color(red: 0.047, green: 0.051, blue: 0.067)
    private let ink = Color(red: 0.910, green: 0.902, blue: 0.882)
    private let muted = Color(red: 0.541, green: 0.557, blue: 0.588)
    private let amber = Color(red: 1.0, green: 0.710, blue: 0.278)

    public init() {}

    public var body: some View {
        ZStack {
            Color(red: 0.043, green: 0.043, blue: 0.047).ignoresSafeArea()

            VStack(spacing: 24) {
                HStack(alignment: .firstTextBaseline) {
                    Text("AMBIENT MIX")
                        .font(.system(size: 12, weight: .medium))
                        .tracking(1.6)
                        .foregroundStyle(muted)
                    Spacer()
                    HStack(alignment: .firstTextBaseline, spacing: 2) {
                        Text(String(format: "%02d", Int(value.rounded())))
                            .font(.system(size: 36, weight: .medium))
                            .monospacedDigit()
                            .foregroundStyle(ink)
                        Text("%")
                            .font(.system(size: 24, weight: .regular))
                            .foregroundStyle(muted)
                    }
                }

                GeometryReader { geo in
                    let pad: CGFloat = 42
                    let trackW = max(geo.size.width - pad * 2, 1)
                    let dropX = pad + trackW * CGFloat(value / 100.0)
                    let dropY = geo.size.height * 0.5
                    let baseR: CGFloat = 32
                    let s = reduceMotion ? 0 : min(max(stretch, -1), 1)
                    let rx = baseR * (1 + abs(s) * 0.12)
                    let ry = baseR * (1 - abs(s) * 0.045)

                    Canvas { ctx, size in
                        let grooveRect = CGRect(x: 0, y: (size.height - 76) / 2, width: size.width, height: 76)
                        let pill = Path(roundedRect: grooveRect, cornerRadius: 38)
                        ctx.fill(pill, with: .color(grooveBg))
                        ctx.stroke(pill, with: .color(.white.opacity(0.08)), lineWidth: 1)

                        // Etched vernier ticks (>= 2px)
                        for i in 0...100 {
                            let isMajor = i % 10 == 0
                            let isMid = !isMajor && i % 5 == 0
                            let tx = pad + trackW * CGFloat(i) / 100.0
                            let top = dropY - (isMajor ? 17 : isMid ? 11.5 : 6.5)
                            let bot = dropY + (isMajor || isMid ? 9 : 6.5)
                            var tick = Path()
                            tick.move(to: CGPoint(x: tx, y: top))
                            tick.addLine(to: CGPoint(x: tx, y: bot))
                            ctx.stroke(
                                tick,
                                with: .color(.white.opacity(isMajor ? 0.58 : isMid ? 0.34 : 0.18)),
                                lineWidth: isMajor ? 2.0 : 1.5
                            )
                        }

                        // Single-accent (#FFB547) active hairline directly beneath the drop
                        var hairline = Path()
                        hairline.move(to: CGPoint(x: dropX, y: dropY - 20))
                        hairline.addLine(to: CGPoint(x: dropX, y: dropY + 20))
                        ctx.stroke(hairline, with: .color(amber.opacity(0.92)), lineWidth: 2)

                        // Warm-white 135° caustic spot on dark groove floor
                        let causticCenter = CGPoint(x: dropX + baseR * 0.65, y: dropY + baseR * 0.40)
                        let causticRect = CGRect(x: causticCenter.x - 28, y: causticCenter.y - 22, width: 56, height: 44)
                        ctx.fill(
                            Path(ellipseIn: causticRect),
                            with: .radialGradient(
                                Gradient(colors: [Color(red: 1, green: 0.97, blue: 0.92).opacity(0.42), .clear]),
                                center: causticCenter,
                                startRadius: 2,
                                endRadius: 28
                            )
                        )

                        // Liquid-glass drop silhouette with 2px tight inner-rim bright meniscus
                        let dropRect = CGRect(x: dropX - rx, y: dropY - ry, width: rx * 2, height: ry * 2)
                        let dropPath = Path(ellipseIn: dropRect)
                        ctx.fill(
                            dropPath,
                            with: .radialGradient(
                                Gradient(colors: [.white.opacity(0.18), .white.opacity(0.06), .black.opacity(0.32)]),
                                center: CGPoint(x: dropX - rx * 0.32, y: dropY - ry * 0.32),
                                startRadius: 2,
                                endRadius: rx * 1.1
                            )
                        )
                        ctx.stroke(dropPath, with: .color(.white.opacity(0.55)), lineWidth: 2)

                        // Top-left studio softbox specular crescent
                        let specRect = CGRect(x: dropX - rx * 0.52, y: dropY - ry * 0.56, width: rx * 0.55, height: ry * 0.32)
                        ctx.fill(Path(ellipseIn: specRect), with: .color(.white.opacity(0.72)))
                    }
                    .contentShape(Rectangle())
                    .gesture(
                        DragGesture(minimumDistance: 0)
                            .onChanged { g in
                                let clamped = min(max((g.location.x - pad) / trackW, 0), 1) * 100
                                let dx = lastX.map { g.location.x - $0 } ?? 0
                                lastX = g.location.x
                                withAnimation(.spring(response: 0.40, dampingFraction: 0.78)) {
                                    value = clamped
                                    stretch = reduceMotion ? 0 : min(max(Double(dx) / 28.0, -1), 1)
                                }
                            }
                            .onEnded { g in
                                lastX = nil
                                let releaseNudge = min(max(Double(g.predictedEndTranslation.width - g.translation.width) * 0.015, -1.1), 1.1)
                                withAnimation(.spring(response: 0.40, dampingFraction: 0.78)) {
                                    value = min(max(value + releaseNudge, 0), 100)
                                    stretch = 0
                                }
                            }
                    )
                }
                .frame(height: 112)

                HStack {
                    Text("Drop")
                        .font(.system(size: 21, weight: .medium))
                        .foregroundStyle(ink)
                    Spacer()
                    Text("Nº 027")
                        .font(.system(size: 12.5, weight: .regular))
                        .foregroundStyle(muted)
                }
            }
            .padding(32)
            .frame(maxWidth: 680)
            .background(
                RoundedRectangle(cornerRadius: 28, style: .continuous)
                    .fill(cardBg)
                    .overlay(
                        RoundedRectangle(cornerRadius: 28, style: .continuous)
                            .strokeBorder(.white.opacity(0.08), lineWidth: 1)
                    )
            )
            .padding(24)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Ambient mix refractive drop control")
        .accessibilityValue("\(Int(value.rounded())) percent")
    }
}
