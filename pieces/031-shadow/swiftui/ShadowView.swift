import SwiftUI

// Lumen 031 · Shadow — SwiftUI port
// Source only: this SwiftUI version has not been compiled yet (not built in Xcode).
//
// Five perforated metal sculptures sit on a dark satin table (#121110) before a warm plaster
// wall (#1A1816) on an obsidian ground (#0B0B0C). Dragging moves a desk lamp (#FFE9C7) along
// a brass rail. Only at each artist's exact lamp angle do the chaotic wall shadows resolve
// into a side-profile silhouette and artist name.
//
// Physics & visual parameters (matched to Web):
// - Lamp spring: stiffness 260, damping 26, mass 1
// - Camera follow spring: stiffness 180, damping 24, mass 1 (35% wall target follow)
// - Soft-to-sharp penumbra ramp: 80 ms before alignment (2–14 pt blur radius)
// - Light detent: 120 ms when crossing a snap slowly
// - Single #FFB547 amber accent on the Play dot
// - Respects accessibilityReduceMotion (direct snap, no overshoot)

private struct ShadowArtist: Identifiable {
    let id: String
    let lines: [String]
    let name: String
    let tracks: Int
}

private struct ShadowSpring {
    static func step(
        _ x: Double,
        _ v: Double,
        target: Double,
        dt: Double,
        stiffness: Double,
        damping: Double
    ) -> (Double, Double) {
        let a = -stiffness * (x - target) - damping * v
        let nv = v + a * dt
        return (x + nv * dt, nv)
    }
}

@MainActor
final class ShadowModel: ObservableObject {
    let artists: [ShadowArtist] = [
        ShadowArtist(id: "halden", lines: ["HALDEN", "GREY"], name: "Halden Grey", tracks: 14),
        ShadowArtist(id: "mira", lines: ["MIRA", "SOLENNE"], name: "Mira Solenne", tracks: 9),
        ShadowArtist(id: "juno", lines: ["JUNO", "ARDENT"], name: "Juno Ardent", tracks: 12),
        ShadowArtist(id: "orrin", lines: ["ORRIN", "VALE"], name: "Orrin Vale", tracks: 7),
        ShadowArtist(id: "kite", lines: ["KITE &", "LUMEN"], name: "Kite & Lumen", tracks: 11),
    ]

    let lampStiffness: Double = 260
    let lampDamping: Double = 26
    let camStiffness: Double = 180
    let camDamping: Double = 24
    let camTargetFollow: Double = 0.35
    let focusDuration: Double = 0.08
    let detentDuration: Double = 0.12

    @Published var lampPos: Double = 0
    @Published var camPos: Double = 0
    @Published var focus: Double = 1
    @Published var targetIndex: Int = 0
    @Published var playingIndex: Int? = nil

    private var lampVel: Double = 0
    private var camVel: Double = 0
    private var isDragging: Bool = false
    private var dragStartPos: Double = 0
    private var detentIndex: Int = -1
    private var detentUntil: TimeInterval = 0

    var nearestIndex: Int {
        max(0, min(artists.count - 1, Int(lampPos.rounded())))
    }

    func snap(to index: Int, reduceMotion: Bool) {
        targetIndex = max(0, min(artists.count - 1, index))
        if reduceMotion {
            lampPos = Double(targetIndex)
            camPos = lampPos
            lampVel = 0
            camVel = 0
            focus = 1
        }
    }

    func beginDrag() {
        isDragging = true
        dragStartPos = lampPos
        lampVel = 0
    }

    func updateDrag(translationX: CGFloat, stageWidth: CGFloat, now: TimeInterval) {
        let pxPerStep = max(130, stageWidth * 0.42)
        var next = dragStartPos - Double(translationX / pxPerStep)
        if next < 0 { next *= 0.32 }
        if next > 4 { next = 4 + (next - 4) * 0.32 }
        let nearest = max(0, min(artists.count - 1, Int(next.rounded())))
        let dist = abs(next - Double(nearest))
        if dist < 0.065 {
            if detentIndex != nearest {
                detentIndex = nearest
                detentUntil = now + detentDuration
            }
            if now < detentUntil {
                next = Double(nearest) + (next - Double(nearest)) * 0.25
            }
        } else if dist > 0.12 {
            detentIndex = -1
        }
        lampPos = next
    }

    func endDrag(predictedDeltaX: CGFloat, stageWidth: CGFloat, reduceMotion: Bool) {
        isDragging = false
        let pxPerStep = max(130, stageWidth * 0.42)
        let projected = lampPos - Double(predictedDeltaX / pxPerStep) * 0.18
        let idx = max(0, min(artists.count - 1, Int(projected.rounded())))
        snap(to: idx, reduceMotion: reduceMotion)
    }

    func tick(dt rawDt: Double, reduceMotion: Bool) {
        let dt = min(0.04, max(0.001, rawDt))
        if !isDragging && !reduceMotion {
            (lampPos, lampVel) = ShadowSpring.step(
                lampPos, lampVel,
                target: Double(targetIndex),
                dt: dt,
                stiffness: lampStiffness,
                damping: lampDamping
            )
        }
        if reduceMotion {
            camPos = lampPos
            camVel = 0
        } else {
            (camPos, camVel) = ShadowSpring.step(
                camPos, camVel,
                target: lampPos,
                dt: dt,
                stiffness: camStiffness,
                damping: camDamping
            )
        }
        let err = abs(lampPos - Double(nearestIndex))
        let rawAlign = max(0, min(1, 1 - err / 0.22))
        let smoothAlign = rawAlign * rawAlign * (3 - 2 * rawAlign)
        if reduceMotion {
            focus = smoothAlign
        } else {
            let stepMax = dt / focusDuration
            focus = smoothAlign > focus
                ? min(smoothAlign, focus + stepMax)
                : max(smoothAlign, focus - stepMax * 1.4)
        }
    }
}

public struct ShadowView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @StateObject private var model = ShadowModel()
    @State private var lastTick: Date = .now

    public init() {}

    public var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            let h = geo.size.height
            let wideLandscape = w >= 1280 && w > h
            let infoSize: CGFloat = wideLandscape ? min(38, max(15, w * 19 / 1920)) : 13
            let dotScale: CGFloat = wideLandscape ? infoSize / 13 : 1
            let artist = model.artists[model.nearestIndex]
            let penumbra = 14.0 - 11.5 * model.focus
            let poolOffsetX = -CGFloat((model.camPos - 2.0) * 18.0 * model.camTargetFollow)
            let lampFrac = CGFloat((model.lampPos + 0.4) / 4.8)

            ZStack {
                Color(red: 0.043, green: 0.043, blue: 0.047).ignoresSafeArea()

                VStack(spacing: 0) {
                    ZStack {
                        Color(red: 0.102, green: 0.094, blue: 0.086)
                        RadialGradient(
                            colors: [
                                Color(red: 1.0, green: 0.914, blue: 0.780).opacity(0.72),
                                Color(red: 1.0, green: 0.914, blue: 0.780).opacity(0.24),
                                .clear,
                            ],
                            center: .center,
                            startRadius: 12,
                            endRadius: wideLandscape ? h * 0.27 : min(w, h) * 0.46
                        )
                        .scaleEffect(x: 1.05, y: 0.88)
                        .offset(x: poolOffsetX, y: wideLandscape ? 0 : -h * 0.04)

                        VStack(spacing: 8) {
                            Capsule()
                                .fill(Color(red: 0.16, green: 0.15, blue: 0.14).opacity(0.82))
                                .frame(width: 44, height: 60)
                            ForEach(artist.lines, id: \.self) { line in
                                Text(line)
                                    .font(.system(size: 32, weight: .semibold, design: .default))
                                    .tracking(2.5)
                                    .foregroundStyle(Color(red: 0.16, green: 0.15, blue: 0.14).opacity(0.86))
                            }
                        }
                        .scaleEffect(x: 1 + (1 - model.focus) * 0.55, y: 1 + (1 - model.focus) * 0.18)
                        .blur(radius: penumbra)
                        .opacity(0.35 + 0.65 * model.focus)
                        .offset(x: poolOffsetX, y: wideLandscape ? 0 : -h * 0.05)
                    }
                    .frame(height: h * (wideLandscape ? 0.77 : 0.64))
                    .clipped()

                    Color(red: 0.071, green: 0.067, blue: 0.063)
                }

                VStack {
                    Spacer()
                    HStack(spacing: 14) {
                        ForEach(0..<model.artists.count, id: \.self) { i in
                            VStack(spacing: 0) {
                                RoundedRectangle(cornerRadius: 2)
                                    .fill(Color.white.opacity(0.14))
                                    .frame(width: 38, height: 74)
                                Ellipse()
                                    .fill(Color.white.opacity(0.18))
                                    .frame(width: 52, height: 12)
                            }
                            .opacity(i == model.nearestIndex ? 0.92 : 0.62)
                        }
                    }
                    .padding(.bottom, 18)

                    ZStack(alignment: .leading) {
                        Capsule()
                            .fill(Color(red: 0.58, green: 0.48, blue: 0.34).opacity(0.45))
                            .frame(height: 3)
                        Circle()
                            .fill(Color(red: 1.0, green: 0.914, blue: 0.780))
                            .frame(width: 14, height: 14)
                            .shadow(color: Color(red: 1.0, green: 0.914, blue: 0.780).opacity(0.55), radius: 10)
                            .offset(x: max(12, min(w - 60, lampFrac * (w - 64))))
                    }
                    .padding(.horizontal, 28)
                    .padding(.bottom, wideLandscape ? h * 0.09 : 146)
                }

                VStack {
                    HStack {
                        Text("ARTISTS")
                            .font(.system(size: 12, weight: .medium))
                            .tracking(1.2)
                            .foregroundStyle(Color.white.opacity(0.56))
                        Spacer()
                        Text(String(format: "%02d / %02d", model.nearestIndex + 1, model.artists.count))
                            .font(.system(size: 12, weight: .medium).monospacedDigit())
                            .foregroundStyle(Color.white.opacity(0.42))
                    }
                    .padding(.horizontal, 24)
                    .padding(.top, 20)

                    Spacer()

                    if wideLandscape {
                    HStack(spacing: infoSize * 2.2) {
                    HStack {
                        Spacer(minLength: 0)
                        Text("Drag to rotate the lamp · aim to read the name")
                            .font(.system(size: wideLandscape ? infoSize * 0.8 : 11))
                            .foregroundStyle(Color(red: 0.604, green: 0.588, blue: 0.557).opacity(0.62))
                    }
                    .frame(minWidth: 0, maxWidth: .infinity, alignment: .trailing)
                        HStack(spacing: wideLandscape ? infoSize * 0.55 : 8) {
                            Text(artist.name)
                                .font(.system(size: infoSize, weight: .medium))
                                .foregroundStyle(Color(red: 0.925, green: 0.910, blue: 0.882).opacity(0.55 + 0.45 * model.focus))
                            Text("·")
                                .font(.system(size: infoSize, weight: .medium))
                                .foregroundStyle(Color(red: 0.925, green: 0.910, blue: 0.882).opacity(0.42))
                            Text("\(artist.tracks) tracks")
                                .font(.system(size: infoSize, weight: .medium).monospacedDigit())
                                .foregroundStyle(Color(red: 0.925, green: 0.910, blue: 0.882).opacity(0.78))
                            Text("·")
                                .font(.system(size: infoSize, weight: .medium))
                                .foregroundStyle(Color(red: 0.925, green: 0.910, blue: 0.882).opacity(0.42))
                            Button {
                                model.playingIndex = model.playingIndex == model.nearestIndex ? nil : model.nearestIndex
                            } label: {
                                HStack(spacing: 6) {
                                    Circle()
                                        .fill(Color(red: 1.0, green: 0.710, blue: 0.278))
                                        .frame(width: 7 * dotScale, height: 7 * dotScale)
                                    Text(model.playingIndex == model.nearestIndex ? "Playing" : "Play")
                                        .font(.system(size: infoSize, weight: .medium))
                                        .foregroundStyle(Color(red: 0.925, green: 0.910, blue: 0.882))
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(Color(red: 0.071, green: 0.067, blue: 0.063).opacity(0.82), in: Capsule())
                                .overlay(Capsule().stroke(Color(red: 1.0, green: 0.914, blue: 0.780).opacity(0.14), lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                        }
                    .fixedSize(horizontal: true, vertical: false)
                        HStack(spacing: 8) {
                            ForEach(0..<model.artists.count, id: \.self) { i in
                                Capsule()
                                    .fill(Color.white.opacity(i == model.nearestIndex ? 0.86 : 0.22))
                                    .frame(width: wideLandscape ? infoSize * (i == model.nearestIndex ? 1.45 : 0.5) : (i == model.nearestIndex ? 18 : 6), height: wideLandscape ? infoSize * 0.5 : 6)
                                    .onTapGesture { model.snap(to: i, reduceMotion: reduceMotion) }
                            }
                        }
                    .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                    }
                    .padding(.bottom, 4)
                    } else {
                    VStack(spacing: 10) {
                        HStack(spacing: wideLandscape ? infoSize * 0.55 : 8) {
                            Text(artist.name)
                                .font(.system(size: infoSize, weight: .medium))
                                .foregroundStyle(Color(red: 0.925, green: 0.910, blue: 0.882).opacity(0.55 + 0.45 * model.focus))
                            Text("·")
                                .font(.system(size: infoSize, weight: .medium))
                                .foregroundStyle(Color(red: 0.925, green: 0.910, blue: 0.882).opacity(0.42))
                            Text("\(artist.tracks) tracks")
                                .font(.system(size: infoSize, weight: .medium).monospacedDigit())
                                .foregroundStyle(Color(red: 0.925, green: 0.910, blue: 0.882).opacity(0.78))
                            Text("·")
                                .font(.system(size: infoSize, weight: .medium))
                                .foregroundStyle(Color(red: 0.925, green: 0.910, blue: 0.882).opacity(0.42))
                            Button {
                                model.playingIndex = model.playingIndex == model.nearestIndex ? nil : model.nearestIndex
                            } label: {
                                HStack(spacing: 6) {
                                    Circle()
                                        .fill(Color(red: 1.0, green: 0.710, blue: 0.278))
                                        .frame(width: 7 * dotScale, height: 7 * dotScale)
                                    Text(model.playingIndex == model.nearestIndex ? "Playing" : "Play")
                                        .font(.system(size: infoSize, weight: .medium))
                                        .foregroundStyle(Color(red: 0.925, green: 0.910, blue: 0.882))
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(Color(red: 0.071, green: 0.067, blue: 0.063).opacity(0.82), in: Capsule())
                                .overlay(Capsule().stroke(Color(red: 1.0, green: 0.914, blue: 0.780).opacity(0.14), lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                        }
                        HStack(spacing: 8) {
                            ForEach(0..<model.artists.count, id: \.self) { i in
                                Capsule()
                                    .fill(Color.white.opacity(i == model.nearestIndex ? 0.86 : 0.22))
                                    .frame(width: wideLandscape ? infoSize * (i == model.nearestIndex ? 1.45 : 0.5) : (i == model.nearestIndex ? 18 : 6), height: wideLandscape ? infoSize * 0.5 : 6)
                                    .onTapGesture { model.snap(to: i, reduceMotion: reduceMotion) }
                            }
                        }
                        Text("Drag to rotate the lamp · aim to read the name")
                            .font(.system(size: wideLandscape ? infoSize * 0.8 : 11))
                            .foregroundStyle(Color(red: 0.604, green: 0.588, blue: 0.557).opacity(0.62))
                    }
                    }
                    .padding(.bottom, 24)
                }
            }
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 2)
                    .onChanged { value in
                        if value.translation == .zero { model.beginDrag() }
                        model.updateDrag(
                            translationX: value.translation.width,
                            stageWidth: w,
                            now: Date().timeIntervalSinceReferenceDate
                        )
                    }
                    .onEnded { value in
                        model.endDrag(
                            predictedDeltaX: value.predictedEndTranslation.width - value.translation.width,
                            stageWidth: w,
                            reduceMotion: reduceMotion
                        )
                    }
            )
            .onAppear { lastTick = .now }
            .task {
                while !Task.isCancelled {
                    try? await Task.sleep(nanoseconds: 16_666_667)
                    let now = Date()
                    let dt = now.timeIntervalSince(lastTick)
                    lastTick = now
                    model.tick(dt: dt, reduceMotion: reduceMotion)
                }
            }
        }
    }
}
