import SwiftUI

// Lumen 024 · Reel — Parallax Depth Cover Carousel + Linked Vernier Scale
// Spring: response 0.38, dampingFraction 0.88 (single amber accent #FFB547 on vernier focal tick)
// Source only: written to match the Web implementation parameters.

struct ReelCover: Identifiable {
    let id: String
    let num: String
    let title: String
    let artist: String
    let catalog: String
    let year: String
    let duration: String
    let bloom: Color
    let baseDark: Color
    let midTone: Color
    let highlight: Color
}

private let reelCovers: [ReelCover] = [
    ReelCover(id: "solstice",   num: "01", title: "Solstice Study",    artist: "Kaito Mori",     catalog: "ECM-01", year: "2026", duration: "04:18",
              bloom: Color(red: 1.00, green: 0.69, blue: 0.27), baseDark: Color(red: 0.11, green: 0.07, blue: 0.05), midTone: Color(red: 0.78, green: 0.44, blue: 0.16), highlight: Color(red: 1.00, green: 0.81, blue: 0.48)),
    ReelCover(id: "nocturne",   num: "02", title: "Nocturne IV",       artist: "Sora Takahashi", catalog: "KRN-04", year: "2025", duration: "05:42",
              bloom: Color(red: 0.36, green: 0.56, blue: 0.92), baseDark: Color(red: 0.05, green: 0.07, blue: 0.12), midTone: Color(red: 0.24, green: 0.44, blue: 0.78), highlight: Color(red: 0.55, green: 0.74, blue: 1.00)),
    ReelCover(id: "terracotta", num: "03", title: "Fluted Clay",       artist: "Elena Rostova",  catalog: "VNL-09", year: "2026", duration: "03:54",
              bloom: Color(red: 0.88, green: 0.45, blue: 0.29), baseDark: Color(red: 0.14, green: 0.08, blue: 0.06), midTone: Color(red: 0.72, green: 0.31, blue: 0.19), highlight: Color(red: 0.91, green: 0.51, blue: 0.36)),
    ReelCover(id: "monolith",   num: "04", title: "Monolith 08",       artist: "Henrik Lind",    catalog: "ARC-12", year: "2024", duration: "06:11",
              bloom: Color(red: 0.72, green: 0.76, blue: 0.82), baseDark: Color(red: 0.08, green: 0.09, blue: 0.11), midTone: Color(red: 0.46, green: 0.50, blue: 0.56), highlight: Color(red: 0.90, green: 0.93, blue: 0.96)),
    ReelCover(id: "dune",       num: "05", title: "Dune Horizon",      artist: "Amara Okafor",   catalog: "SLT-07", year: "2025", duration: "04:36",
              bloom: Color(red: 0.85, green: 0.71, blue: 0.53), baseDark: Color(red: 0.13, green: 0.10, blue: 0.08), midTone: Color(red: 0.68, green: 0.53, blue: 0.36), highlight: Color(red: 0.90, green: 0.78, blue: 0.62)),
    ReelCover(id: "garnet",     num: "06", title: "Velvet Refraction", artist: "Clara Vance",    catalog: "MRN-18", year: "2026", duration: "04:05",
              bloom: Color(red: 0.84, green: 0.29, blue: 0.35), baseDark: Color(red: 0.14, green: 0.04, blue: 0.06), midTone: Color(red: 0.66, green: 0.16, blue: 0.23), highlight: Color(red: 0.91, green: 0.39, blue: 0.45)),
    ReelCover(id: "bronze",     num: "07", title: "Bronze Echo",       artist: "Theo Marceau",   catalog: "BRZ-24", year: "2026", duration: "05:19",
              bloom: Color(red: 0.80, green: 0.57, blue: 0.37), baseDark: Color(red: 0.12, green: 0.09, blue: 0.07), midTone: Color(red: 0.62, green: 0.40, blue: 0.24), highlight: Color(red: 0.85, green: 0.64, blue: 0.44))
]

public struct ReelView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var position: Double = 2.0
    @State private var dragBase: Double = 2.0
    @State private var isDragging: Bool = false
    @State private var showDecimal: Bool = false
    @State private var settleTask: Task<Void, Never>?

    private let amber = Color(red: 1.0, green: 181.0 / 255.0, blue: 71.0 / 255.0)
    private let bgColor = Color(red: 10.0 / 255.0, green: 11.0 / 255.0, blue: 13.0 / 255.0)
    private let ticksPerCard = 10
    private let tickSpacing: CGFloat = 12
    private let parallaxArtMax: CGFloat = 18
    private let parallaxFoilMax: CGFloat = 8

    public init() {}

    private var activeIndex: Int {
        min(max(Int(position.rounded()), 0), reelCovers.count - 1)
    }

    private var activeCover: ReelCover {
        reelCovers[activeIndex]
    }

    public var body: some View {
        GeometryReader { geo in
            let cardSize = min(340, min(geo.size.height * 0.40, geo.size.width * 0.66))

            ZStack {
                bgColor.ignoresSafeArea()

                // Ambient color bloom behind active cover
                RadialGradient(
                    colors: [
                        activeCover.bloom.opacity(0.22),
                        activeCover.bloom.opacity(0.08),
                        .clear
                    ],
                    center: UnitPoint(x: 0.5, y: 0.44),
                    startRadius: 12,
                    endRadius: min(geo.size.width * 0.65, 460)
                )
                .ignoresSafeArea()
                .animation(.easeOut(duration: 0.35), value: activeIndex)

                VStack(spacing: 24) {
                    // Depth Carousel
                    ZStack {
                        ForEach(Array(reelCovers.enumerated()), id: \.element.id) { idx, cover in
                            let d = Double(idx) - position
                            let absD = abs(d)
                            let spreadX = tanh(d * 1.15) * Double(cardSize * 0.16) + d * Double(cardSize * 0.76)
                            let scale = 0.56 + 0.44 / (1.0 + 0.78 * d * d)
                            let rotY = reduceMotion ? 0 : min(max(-d * 15.0, -28.0), 28.0)
                            let focus = min(max(1.0 - absD * 0.9, 0), 1)
                            let artTx = reduceMotion ? 0 : CGFloat(min(max(d * Double(-parallaxArtMax), Double(-parallaxArtMax)), Double(parallaxArtMax)))
                            let foilTx = reduceMotion ? 0 : CGFloat(min(max(d * Double(-parallaxFoilMax), Double(-parallaxFoilMax)), Double(parallaxFoilMax)))

                            ReelCardView(
                                cover: cover,
                                cardSize: cardSize,
                                artOffsetX: artTx,
                                foilOffsetX: foilTx,
                                focus: focus,
                                scrimOpacity: min(absD * 0.34, 0.68)
                            )
                            .scaleEffect(scale)
                            .rotation3DEffect(.degrees(rotY), axis: (x: 0, y: 1, z: 0), perspective: 0.45)
                            .offset(x: CGFloat(spreadX), y: CGFloat(min(d * d * 4.5, 22)))
                            .opacity(min(max(1.0 - max(0, absD - 2.0) * 0.45, 0), 1))
                            .zIndex(20.0 - absD * 4.0)
                            .onTapGesture {
                                if idx != activeIndex {
                                    snapTo(Double(idx))
                                }
                            }
                        }
                    }
                    .frame(height: cardSize + 28)
                    .contentShape(Rectangle())
                    .gesture(carouselDragGesture(pixelsPerCard: cardSize * 0.82))

                    // Linked Pixel-Aligned Vernier Scale
                    VStack(spacing: 4) {
                        Canvas { ctx, size in
                            drawVernier(ctx: &ctx, size: size, currentPos: position)
                        }
                        .frame(width: min(560, geo.size.width * 0.88), height: 62)
                        .gesture(carouselDragGesture(pixelsPerCard: tickSpacing * CGFloat(ticksPerCard)))

                        HStack(spacing: 8) {
                            Text(formattedReadout)
                                .foregroundColor(amber)
                                .fontWeight(.semibold)
                            Text("/")
                            Text(String(format: "%02d", reelCovers.count))
                        }
                        .font(.system(size: 11, weight: .medium, design: .default).monospacedDigit())
                        .tracking(1.5)
                        .foregroundColor(Color(red: 82.0 / 255.0, green: 86.0 / 255.0, blue: 96.0 / 255.0))
                    }

                    // Staggered Metadata
                    VStack(spacing: 4) {
                        Text(activeCover.title)
                            .font(.system(size: 23, weight: .semibold))
                            .foregroundColor(Color(red: 242.0 / 255.0, green: 240.0 / 255.0, blue: 236.0 / 255.0))
                            .id("title-\(activeCover.id)")
                            .transition(reduceMotion ? .opacity : .asymmetric(insertion: .move(edge: .bottom).combined(with: .opacity), removal: .move(edge: .top).combined(with: .opacity)))

                        Text("\(activeCover.artist) · \(activeCover.catalog) · \(activeCover.year)")
                            .font(.system(size: 13, weight: .regular).monospacedDigit())
                            .foregroundColor(Color(red: 139.0 / 255.0, green: 143.0 / 255.0, blue: 152.0 / 255.0))
                            .id("sub-\(activeCover.id)")
                            .transition(.opacity)
                    }
                    .animation(reduceMotion ? .easeInOut(duration: 0.16) : .timingCurve(0.22, 1.0, 0.36, 1.0, duration: 0.22), value: activeIndex)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
    }

    private var formattedReadout: String {
        let val = min(max(position + 1.0, 1.0), Double(reelCovers.count))
        if showDecimal {
            return String(format: "%05.2f", val)
        }
        return String(format: "%02d", Int(val.rounded()))
    }

    private func carouselDragGesture(pixelsPerCard: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 2)
            .onChanged { value in
                if !isDragging {
                    isDragging = true
                    dragBase = position
                    settleTask?.cancel()
                    showDecimal = true
                }
                let raw = dragBase - Double(value.translation.width / pixelsPerCard)
                position = rubberBand(raw)
            }
            .onEnded { value in
                isDragging = false
                let predicted = dragBase - Double(value.predictedEndTranslation.width / pixelsPerCard)
                let target = min(max(predicted.rounded(), 0), Double(reelCovers.count - 1))
                snapTo(target)
            }
    }

    private func snapTo(_ target: Double) {
        settleTask?.cancel()
        showDecimal = true
        let anim: Animation = reduceMotion
            ? .easeInOut(duration: 0.16)
            : .spring(response: 0.38, dampingFraction: 0.88)
        withAnimation(anim) {
            position = target
        }
        settleTask = Task {
            try? await Task.sleep(nanoseconds: 380_000_000 + 180_000_000)
            if !Task.isCancelled && !isDragging {
                await MainActor.run { showDecimal = false }
            }
        }
    }

    private func rubberBand(_ raw: Double) -> Double {
        let maxIdx = Double(reelCovers.count - 1)
        if raw < 0 {
            let over = -raw
            return -(over * 0.28) / (1.0 + over * 0.35)
        }
        if raw > maxIdx {
            let over = raw - maxIdx
            return maxIdx + (over * 0.28) / (1.0 + over * 0.35)
        }
        return raw
    }

    private func drawVernier(ctx: inout GraphicsContext, size: CGSize, currentPos: Double) {
        let cx = (size.width * 0.5).rounded()
        let baseBottom = (size.height - 6).rounded()
        let totalTicks = (reelCovers.count - 1) * ticksPerCard

        for t in 0...totalTicks {
            let tickPos = Double(t) / Double(ticksPerCard)
            let x = (cx + CGFloat((tickPos - currentPos) * Double(ticksPerCard)) * tickSpacing).rounded()
            if x < -12 || x > size.width + 12 { continue }

            let dist = abs(x - cx)
            let edgeFade = min(max(1.0 - max(0, dist - size.width * 0.34) / (size.width * 0.16), 0), 1)
            if edgeFade <= 0.01 { continue }

            let isMajor = (t % ticksPerCard) == 0
            let isMid = !isMajor && (t % (ticksPerCard / 2)) == 0
            let focus = exp(-(dist * dist) / (2 * 36 * 36))
            let amberMix = exp(-(dist * dist) / (2 * 12 * 12))

            let baseLen: CGFloat = isMajor ? 16 : (isMid ? 11 : 7)
            let len = (baseLen + focus * (isMajor ? 9 : 6)).rounded()

            let r = (96 + (232 - 96) * focus) * (1 - amberMix) + 255 * amberMix
            let g = (100 + (230 - 100) * focus) * (1 - amberMix) + 181 * amberMix
            let b = (110 + (225 - 110) * focus) * (1 - amberMix) + 71 * amberMix
            let alpha = edgeFade * ((isMajor ? 0.62 : 0.34) + (1.0 - (isMajor ? 0.62 : 0.34)) * focus)

            var path = Path()
            path.move(to: CGPoint(x: x, y: baseBottom))
            path.addLine(to: CGPoint(x: x, y: baseBottom - len))
            ctx.stroke(path, with: .color(Color(red: r / 255, green: g / 255, blue: b / 255, opacity: alpha)), lineWidth: 2)
        }

        // Center focal hairline (2pt) & amber diamond pointer
        var focal = Path()
        focal.move(to: CGPoint(x: cx, y: baseBottom + 2))
        focal.addLine(to: CGPoint(x: cx, y: baseBottom - 28))
        ctx.stroke(focal, with: .color(amber.opacity(0.96)), lineWidth: 2)

        var diamond = Path()
        diamond.move(to: CGPoint(x: cx, y: baseBottom - 35))
        diamond.addLine(to: CGPoint(x: cx + 3.2, y: baseBottom - 31.6))
        diamond.addLine(to: CGPoint(x: cx, y: baseBottom - 28.2))
        diamond.addLine(to: CGPoint(x: cx - 3.2, y: baseBottom - 31.6))
        diamond.closeSubpath()
        ctx.fill(diamond, with: .color(amber))
    }
}

private struct ReelCardView: View {
    let cover: ReelCover
    let cardSize: CGFloat
    let artOffsetX: CGFloat
    let foilOffsetX: CGFloat
    let focus: Double
    let scrimOpacity: Double

    var body: some View {
        ZStack {
            // Oversized inner artwork layer (+/-18pt parallax)
            ZStack {
                LinearGradient(colors: [cover.baseDark, cover.midTone.opacity(0.55), cover.baseDark], startPoint: .topLeading, endPoint: .bottomTrailing)
                RadialGradient(colors: [cover.highlight.opacity(0.75), cover.midTone.opacity(0.35), .clear], center: UnitPoint(x: 0.54, y: 0.44), startRadius: 6, endRadius: cardSize * 0.55)
                Circle()
                    .strokeBorder(cover.highlight.opacity(0.35), lineWidth: 1.5)
                    .frame(width: cardSize * 0.52, height: cardSize * 0.52)
            }
            .frame(width: cardSize * 1.24, height: cardSize * 1.24)
            .offset(x: artOffsetX)

            // Foreground foil layer (+/-8pt parallax)
            VStack {
                HStack {
                    Text(cover.catalog)
                        .font(.system(size: 10, weight: .medium).monospacedDigit())
                        .padding(.horizontal, 7)
                        .padding(.vertical, 3)
                        .background(Color.black.opacity(0.34), in: Capsule())
                        .overlay(Capsule().stroke(Color.white.opacity(0.14), lineWidth: 1))
                    Spacer()
                    Text(cover.num)
                        .font(.system(size: 10, weight: .medium).monospacedDigit())
                }
                Spacer()
                HStack {
                    Text(cover.year)
                    Spacer()
                    Text(cover.duration)
                }
                .font(.system(size: 10, weight: .regular).monospacedDigit())
                .opacity(0.72)
            }
            .foregroundColor(.white.opacity(0.76))
            .padding(16)
            .offset(x: foilOffsetX)
            .opacity(0.35 + focus * 0.65)

            // Depth scrim
            Color(red: 8.0 / 255.0, green: 9.0 / 255.0, blue: 11.0 / 255.0)
                .opacity(scrimOpacity)
        }
        .frame(width: cardSize, height: cardSize)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .stroke(Color.white.opacity(0.14 * (0.35 + focus * 0.65)), lineWidth: 1)
        )
        .shadow(color: Color.black.opacity(0.62), radius: 28, x: 0, y: 18)
    }
}
