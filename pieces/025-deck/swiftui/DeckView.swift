// Lumen 025 — Deck (SwiftUI)
// Stacked cards that expand in place and pull back mid motion.
// Source only: not compiled, not run on a device or simulator.

import SwiftUI

struct DeckTrack: Identifiable {
    let id = UUID()
    let number: String
    let name: String
    let duration: String
}

struct DeckItem: Identifiable {
    let id: String
    let indexLabel: String
    let eyebrow: String
    let title: String
    let artist: String
    let duration: String
    let edition: String
    let accentCore: Color
    let progress: Double
    let tracks: [DeckTrack]
}

private let deckSampleItems: [DeckItem] = [
    DeckItem(
        id: "amber-meridian",
        indexLabel: "01 / 05",
        eyebrow: "AMBIENT · MODULAR",
        title: "Amber Meridian",
        artist: "Kaito Mori",
        duration: "42:18",
        edition: "ECM · 24-BIT",
        accentCore: Color(red: 1.0, green: 0.71, blue: 0.28),
        progress: 0.34,
        tracks: [
            DeckTrack(number: "01", name: "Solstice Harmonics", duration: "04:28"),
            DeckTrack(number: "02", name: "Brass & Tape Loop II", duration: "05:14"),
            DeckTrack(number: "03", name: "Warm Meridian", duration: "04:02"),
            DeckTrack(number: "04", name: "Quiet Dusk Study", duration: "04:55"),
        ]
    ),
    DeckItem(
        id: "quiet-architecture",
        indexLabel: "02 / 05",
        eyebrow: "DESIGN PODCAST · EP. 14",
        title: "Quiet Architecture",
        artist: "Sora & Lin",
        duration: "38:04",
        edition: "STEREO · 48KHZ",
        accentCore: Color(red: 0.69, green: 0.75, blue: 0.82),
        progress: 0.22,
        tracks: [
            DeckTrack(number: "01", name: "Spaces Between Frames", duration: "08:02"),
            DeckTrack(number: "02", name: "Tactile Physics in UI", duration: "10:15"),
            DeckTrack(number: "03", name: "Why Springs Beat Curves", duration: "08:58"),
            DeckTrack(number: "04", name: "Restraint & Light", duration: "10:49"),
        ]
    ),
    DeckItem(
        id: "cobalt-nocturne",
        indexLabel: "03 / 05",
        eyebrow: "FELT PIANO · TAPE",
        title: "Cobalt Nocturne",
        artist: "Nadia Vesper",
        duration: "34:50",
        edition: "ANALOG MASTER",
        accentCore: Color(red: 0.28, green: 0.49, blue: 0.83),
        progress: 0.48,
        tracks: [
            DeckTrack(number: "01", name: "Blue Hour Prelude", duration: "03:44"),
            DeckTrack(number: "02", name: "Felt Hammers in Rain", duration: "04:46"),
            DeckTrack(number: "03", name: "Nocturne in Fourths", duration: "05:12"),
            DeckTrack(number: "04", name: "Ivory Afterimage", duration: "04:18"),
        ]
    ),
]

struct DeckView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var cardSpace

    @State private var items = deckSampleItems
    @State private var dragOffset: CGSize = .zero
    @State private var isExpanded = false
    @State private var dismissDragY: CGFloat = 0
    @State private var isPlaying = false
    @State private var activeTrackIndex = 0
    @State private var progress: Double = 0.34

    // Spec spring parameters
    private let stackSpring = Animation.spring(response: 0.36, dampingFraction: 0.84)
    private let expandSpring = Animation.spring(response: 0.38, dampingFraction: 0.88)
    private let amber = Color(red: 1.0, green: 0.71, blue: 0.28)
    private let warmWhite = Color(red: 0.957, green: 0.949, blue: 0.933)

    private var frontItem: DeckItem { items[0] }

    var body: some View {
        ZStack {
            Color(red: 0.039, green: 0.043, blue: 0.051).ignoresSafeArea()

            // Soft radial ambient glow (0.18 center -> 0.06 at 60% -> 0 edge)
            RadialGradient(
                stops: [
                    .init(color: frontItem.accentCore.opacity(0.18), location: 0.0),
                    .init(color: frontItem.accentCore.opacity(0.06), location: 0.60),
                    .init(color: .clear, location: 1.0),
                ],
                center: .center,
                startRadius: 10,
                endRadius: 340
            )
            .ignoresSafeArea()

            if isExpanded {
                expandedCardView(frontItem)
                    .offset(y: max(0, dismissDragY))
                    .gesture(dismissGesture)
                    .transition(.opacity)
            } else {
                stackedDeckView
            }
        }
    }

    private var stackedDeckView: some View {
        ZStack {
            ForEach(Array(items.enumerated().reversed()), id: \.element.id) { idx, item in
                let isFront = idx == 0
                let dragProg = min(1, hypot(dragOffset.width, dragOffset.height * 0.6) / 108)
                let d = isFront ? 0.0 : max(0.0, Double(idx) - dragProg)
                let scale = max(0.76, 1.0 - d * 0.06)
                let protrude: CGFloat = d <= 1 ? CGFloat(d) * 14 : 14 + CGFloat(d - 1) * 12
                let opacity: Double = isFront ? 1.0 : (d <= 1 ? 1 - 0.14 * d : max(0, 0.86 - 0.24 * (d - 1)))

                collapsedCard(item, slot: idx)
                    .scaleEffect(scale)
                    .offset(
                        x: isFront ? dragOffset.width : 0,
                        y: (isFront ? dragOffset.height * 0.58 : 0) + protrude + CGFloat(1 - scale) * 200
                    )
                    .rotationEffect(.degrees(isFront && !reduceMotion ? Double(dragOffset.width) * 0.044 : 0))
                    .opacity(opacity)
                    .zIndex(Double(items.count - idx))
                    .allowsHitTesting(isFront)
                    .onTapGesture {
                        withAnimation(reduceMotion ? .easeInOut(duration: 0.18) : expandSpring) {
                            isExpanded = true
                            isPlaying = true
                            progress = item.progress
                        }
                    }
                    .gesture(isFront ? stackDragGesture : nil)
            }
        }
        .frame(maxWidth: 348, maxHeight: 448)
    }

    private func collapsedCard(_ item: DeckItem, slot: Int) -> some View {
        let surface = slot == 1
            ? Color(red: 0.094, green: 0.102, blue: 0.133) // #181A22
            : (slot == 2 ? Color(red: 0.075, green: 0.082, blue: 0.106) : Color(red: 0.078, green: 0.086, blue: 0.102))
        let edgeOpacity = slot == 0 ? 0.14 : (slot == 1 ? 0.09 : 0.06)

        return VStack(alignment: .leading, spacing: 14) {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .fill(item.accentCore.opacity(0.28))
                .matchedGeometryEffect(id: "\(item.id)-art", in: cardSpace)
                .frame(height: 258)
                .overlay(alignment: .topLeading) {
                    Text(item.indexLabel)
                        .font(.system(size: 10, weight: .medium).monospacedDigit())
                        .foregroundStyle(warmWhite.opacity(0.88))
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(.black.opacity(0.48), in: Capsule())
                        .padding(12)
                }

            VStack(alignment: .leading, spacing: 4) {
                Text(item.eyebrow)
                    .font(.system(size: 10.5, weight: .medium))
                    .tracking(1.1)
                    .foregroundStyle(warmWhite.opacity(0.52))
                Text(item.title)
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundStyle(warmWhite)
                    .matchedGeometryEffect(id: "\(item.id)-title", in: cardSpace)
                Text(item.artist)
                    .font(.system(size: 13.5))
                    .foregroundStyle(warmWhite.opacity(0.64))
            }

            // Single amber accent (#FFB547) progress bridge
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(.white.opacity(0.11)).frame(height: 2.2)
                    Capsule().fill(amber).frame(width: g.size.width * item.progress, height: 2.2)
                }
            }
            .frame(height: 4)
            .matchedGeometryEffect(id: "\(item.id)-bar", in: cardSpace)

            HStack {
                Text("\(item.tracks.count) tracks · Tap to open")
                Spacer()
                Text(item.duration).monospacedDigit()
            }
            .font(.system(size: 11))
            .foregroundStyle(warmWhite.opacity(0.56))
        }
        .padding(16)
        .background(surface, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .stroke(.white.opacity(edgeOpacity), lineWidth: 1)
        )
    }

    private func expandedCardView(_ item: DeckItem) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            Capsule()
                .fill(warmWhite.opacity(0.24))
                .frame(width: 38, height: 4)
                .frame(maxWidth: .infinity)

            HStack(spacing: 18) {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(item.accentCore.opacity(0.32))
                    .matchedGeometryEffect(id: "\(item.id)-art", in: cardSpace)
                    .frame(width: 112, height: 112)

                VStack(alignment: .leading, spacing: 5) {
                    Text(item.eyebrow)
                        .font(.system(size: 10.5, weight: .medium))
                        .tracking(1.1)
                        .foregroundStyle(warmWhite.opacity(0.52))
                    Text(item.title)
                        .font(.system(size: 22, weight: .semibold))
                        .foregroundStyle(warmWhite)
                        .matchedGeometryEffect(id: "\(item.id)-title", in: cardSpace)
                    Text(item.artist)
                        .font(.system(size: 13.5))
                        .foregroundStyle(warmWhite.opacity(0.64))
                }
                Spacer()
            }

            // Single amber accent (#FFB547) scrubber + thumb
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(.white.opacity(0.11)).frame(height: 4)
                    Capsule().fill(amber).frame(width: g.size.width * progress, height: 4)
                    Circle()
                        .fill(Color(red: 1.0, green: 0.82, blue: 0.52))
                        .frame(width: 10, height: 10)
                        .offset(x: max(0, g.size.width * progress - 5))
                }
            }
            .frame(height: 12)
            .matchedGeometryEffect(id: "\(item.id)-bar", in: cardSpace)

            // Transport: warm white (#F4F2EE) play button + muted warm gray status
            HStack {
                HStack(spacing: 7) {
                    Circle().fill(warmWhite.opacity(isPlaying ? 0.62 : 0.28)).frame(width: 6, height: 6)
                    Text(isPlaying ? "NOW PLAYING" : "PAUSED")
                        .font(.system(size: 11, weight: .medium))
                        .tracking(0.6)
                        .foregroundStyle(warmWhite.opacity(0.55))
                }
                Spacer()
                Button {
                    isPlaying.toggle()
                } label: {
                    Image(systemName: isPlaying ? "pause.fill" : "play.fill")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Color(red: 0.067, green: 0.071, blue: 0.086)) // #111216
                        .frame(width: 40, height: 40)
                        .background(warmWhite, in: Circle())
                }
            }

            VStack(spacing: 4) {
                ForEach(Array(item.tracks.enumerated()), id: \.element.id) { idx, tr in
                    let active = idx == activeTrackIndex
                    Button {
                        activeTrackIndex = idx
                        isPlaying = true
                    } label: {
                        HStack(spacing: 12) {
                            Text(tr.number)
                                .font(.system(size: 11, weight: .medium).monospacedDigit())
                                .foregroundStyle(warmWhite.opacity(active ? 0.55 : 0.38))
                            Text(tr.name)
                                .font(.system(size: 13))
                                .foregroundStyle(warmWhite.opacity(active ? 0.96 : 0.78))
                            Spacer()
                            Text(tr.duration)
                                .font(.system(size: 11.5).monospacedDigit())
                                .foregroundStyle(warmWhite.opacity(0.52))
                        }
                        .padding(.horizontal, 16)
                        .frame(height: 44)
                        .background(active ? .white.opacity(0.06) : .clear, in: RoundedRectangle(cornerRadius: 10))
                    }
                }
            }

            Spacer(minLength: 0)

            HStack {
                Text(item.edition)
                Spacer()
                Text("Pull down to return")
            }
            .font(.system(size: 11))
            .foregroundStyle(warmWhite.opacity(0.62))
        }
        .padding(24)
        .frame(maxWidth: 512, maxHeight: 572)
        .background(Color(red: 0.078, green: 0.086, blue: 0.102), in: RoundedRectangle(cornerRadius: 28, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 28, style: .continuous)
                .stroke(.white.opacity(0.14), lineWidth: 1)
        )
    }

    private var stackDragGesture: some Gesture {
        DragGesture()
            .onChanged { value in
                dragOffset = value.translation
            }
            .onEnded { value in
                let fling = abs(value.translation.width) > 108 || abs(value.predictedEndTranslation.width) > 220
                withAnimation(reduceMotion ? .easeInOut(duration: 0.18) : stackSpring) {
                    if fling {
                        let first = items.removeFirst()
                        items.append(first)
                    }
                    dragOffset = .zero
                }
            }
    }

    private var dismissGesture: some Gesture {
        DragGesture()
            .onChanged { value in
                dismissDragY = value.translation.height
            }
            .onEnded { value in
                let shouldDismiss = value.translation.height > 80 || value.predictedEndTranslation.height > 180
                withAnimation(reduceMotion ? .easeInOut(duration: 0.18) : expandSpring) {
                    if shouldDismiss {
                        isExpanded = false
                    }
                    dismissDragY = 0
                }
            }
    }
}
