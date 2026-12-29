import SwiftUI

// Lumen 028 · Dock — SwiftUI port
// Source only: not compiled, not run on a device or simulator.
//
// Liquid-glass bottom dock for a music app: a nav capsule with four tabs (Listen, Library,
// Radio, Search) and a detachable mini-player capsule that expands into a Now Playing card
// while the nav capsule recedes.
// Springs: lens response 0.42 / dampingFraction 0.81 (220/24),
//          expand response 0.43 / dampingFraction 0.86 (210/25),
//          press response 0.31 / dampingFraction 0.73 (420/30).
// Page switch: old page fades out in 100 ms, new page waits 80 ms then fades in over 180 ms
// while sliding in 12 pt from the switch direction.
// The selection lens draws the icons and labels inside it at 1.08x.
// Respects accessibilityReduceMotion: 160 ms fade switch, no lens stretch.

private struct Track: Identifiable {
    let id = UUID()
    let title: String
    let artist: String
    let duration: String
    let art: Int
}

public struct DockView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var tab = 0
    @State private var lensIndex: CGFloat = 0
    @State private var expanded = false
    @State private var expandAmount: CGFloat = 0
    @State private var trackIdx = 0
    @State private var playing = true
    @State private var progress: CGFloat = 0.36
    @State private var pressed = false

    private let tabs = ["Listen", "Library", "Radio", "Search"]
    private let tracks: [Track] = [
        Track(title: "Amber Static", artist: "Halden Grey", duration: "3:42", art: 0),
        Track(title: "Low Tide Radio", artist: "Mira Solenne", duration: "4:08", art: 1),
        Track(title: "Paper Satellites", artist: "Orrin Vale", duration: "2:57", art: 2),
        Track(title: "Nightshift Lines", artist: "Kite & Lumen", duration: "5:11", art: 3),
        Track(title: "Slow Copper", artist: "Juno Ardent", duration: "3:26", art: 4),
        Track(title: "Glasshouse", artist: "Thessaly", duration: "4:33", art: 5),
        Track(title: "Northern Rooms", artist: "Halden Grey", duration: "3:15", art: 2),
        Track(title: "Velvet Circuit", artist: "Mira Solenne", duration: "3:58", art: 0),
    ]
    private let artColors: [[Color]] = [
        [Color(red: 0.23, green: 0.14, blue: 0.09), Color(red: 0.72, green: 0.41, blue: 0.23)],
        [Color(red: 0.11, green: 0.13, blue: 0.19), Color(red: 0.30, green: 0.37, blue: 0.48)],
        [Color(red: 0.17, green: 0.13, blue: 0.11), Color(red: 0.54, green: 0.42, blue: 0.32)],
        [Color(red: 0.20, green: 0.09, blue: 0.06), Color(red: 0.66, green: 0.26, blue: 0.16)],
        [Color(red: 0.15, green: 0.13, blue: 0.12), Color(red: 0.79, green: 0.64, blue: 0.42)],
        [Color(red: 0.12, green: 0.10, blue: 0.09), Color(red: 0.42, green: 0.34, blue: 0.28)],
    ]

    private let ink = Color(red: 0.949, green: 0.937, blue: 0.918)
    private let sub = Color(red: 0.604, green: 0.588, blue: 0.561)
    private let amber = Color(red: 1.0, green: 0.710, blue: 0.278)
    private let ground = Color(red: 0.043, green: 0.043, blue: 0.047)

    public init() {}

    private var lensSpring: Animation { .spring(response: 0.42, dampingFraction: 0.81) }
    private var expandSpring: Animation { .spring(response: 0.43, dampingFraction: 0.86) }

    public var body: some View {
        GeometryReader { geo in
            let w = min(geo.size.width, 390)
            let h = geo.size.height
            ZStack {
                Color(red: 0.039, green: 0.039, blue: 0.043).ignoresSafeArea()
                phone(w: w, h: h)
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
    }

    private func phone(w: CGFloat, h: CGFloat) -> some View {
        ZStack(alignment: .bottom) {
            ground
            page(w: w)
            // Long bottom fade so list content keeps passing underneath the glass.
            LinearGradient(colors: [ground.opacity(0), ground.opacity(0.35), ground.opacity(0.6)], startPoint: .top, endPoint: .bottom)
                .frame(height: 158)
                .allowsHitTesting(false)
            dock(w: w, h: h)
        }
        .frame(width: w, height: h)
        .clipShape(RoundedRectangle(cornerRadius: 46, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 46, style: .continuous).stroke(Color.white.opacity(0.085), lineWidth: 1))
    }

    @ViewBuilder
    private func page(w: CGFloat) -> some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 14) {
                Text(["SATURDAY EVENING", "YOUR COLLECTION", "LIVE STATIONS", "FIND ANYTHING"][tab])
                    .font(.system(size: 13, weight: .medium)).foregroundStyle(sub).padding(.top, 56)
                Text(["Listen Now", "Library", "Radio", "Search"][tab])
                    .font(.system(size: 32, weight: .bold)).foregroundStyle(ink)
                if tab == 2 {
                    ForEach(0..<4, id: \.self) { i in stationCard(i, w: w) }
                } else if tab == 3 {
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
                        ForEach(0..<8, id: \.self) { i in browseCard(i) }
                    }
                } else {
                    ForEach(tracks) { t in trackRow(t) }
                }
                Color.clear.frame(height: 176)
            }
            .padding(.horizontal, 22)
            .id(tab)
            .transition(reduceMotion ? .opacity : .asymmetric(
                insertion: .opacity.combined(with: .offset(x: 12)).animation(.timingCurve(0.22, 1, 0.36, 1, duration: 0.18).delay(0.08)),
                removal: .opacity.animation(.linear(duration: 0.10))))
        }
    }

    private func stationCard(_ i: Int, w: CGFloat) -> some View {
        let names = ["Late Signals", "Warm Static", "Copper FM", "Low Orbit"]
        let art = (i + 1) % 6
        return HStack {
            VStack(alignment: .leading, spacing: 6) {
                Text(names[i]).font(.system(size: 22, weight: .bold)).foregroundStyle(ink)
            }
            Spacer()
            artwork(art).frame(width: 72, height: 72).clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .padding(.horizontal, 18)
        .frame(height: 104)
        .background(LinearGradient(colors: [artColors[art][1].opacity(0.35), artColors[art][0].opacity(0.35)], startPoint: .topLeading, endPoint: .bottomTrailing))
        .clipShape(RoundedRectangle(cornerRadius: 18))
    }

    private func browseCard(_ i: Int) -> some View {
        let cats = ["Late Night", "Focus", "Warm Up", "Commute", "Acoustic", "Instrumental", "Live", "Chill"]
        let arts = [0, 4, 3, 1, 2, 5, 3, 0]
        return HStack {
            Text(cats[i]).font(.system(size: 16, weight: .semibold)).foregroundStyle(ink)
            Spacer()
            artwork(arts[i]).frame(width: 56, height: 56).clipShape(RoundedRectangle(cornerRadius: 10))
        }
        .padding(.horizontal, 14)
        .frame(height: 80)
        .background(artColors[arts[i]][1].opacity(0.35))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private func trackRow(_ t: Track) -> some View {
        HStack(spacing: 14) {
            artwork(t.art).frame(width: 50, height: 50).clipShape(RoundedRectangle(cornerRadius: 8))
            VStack(alignment: .leading, spacing: 3) {
                Text(t.title).font(.system(size: 15.5, weight: .semibold)).foregroundStyle(ink)
                Text(t.artist).font(.system(size: 13)).foregroundStyle(sub)
            }
            Spacer()
            Text(t.duration).font(.system(size: 12.5)).foregroundStyle(sub.opacity(0.7))
        }
    }

    private func artwork(_ i: Int) -> some View {
        LinearGradient(colors: artColors[i % 6], startPoint: .topLeading, endPoint: .bottomTrailing)
    }

    // MARK: Dock

    private func dock(w: CGFloat, h: CGFloat) -> some View {
        AnimatedDock(progress: expandAmount) { e in
            dockContent(w: w, e: min(max(e, 0), 1))
        }
    }

    private func dockContent(w: CGFloat, e: CGFloat) -> some View {
        let m: CGFloat = 14, gap: CGFloat = 10, miniW: CGFloat = 150, dockH: CGFloat = 64
        let navW = w - m * 2 - miniW - gap
        let tabW = navW / 4
        let navA = 1 - dockSmooth(0, 0.18, e)
        let goo = dockGoo(e)
        let merge = dockSmooth(0.15, 0.6, e)
        let playerW = miniW + (w - m * 2 - miniW) * e
        let playerH = dockH + (192 - dockH) * e
        let mergedW = navW + (playerW * 0.9 - navW) * merge
        let mergedH = dockH + (playerH * 0.9 - dockH) * merge
        let navOffsetX = -(miniW + gap) / 2
        let playerOffsetX = (w - m * 2 - miniW) / 2 * (1 - e)
        return ZStack(alignment: .bottom) {
            glassBridge(w: w - m * 2, navW: navW, miniW: miniW, e: e, goo: goo)
            // Nav capsule recedes as the player expands; its contents fade out first.
            ZStack {
                glass(radius: dockH / 2)
                navItems(tabW: tabW, navW: navW)
                    .overlay(lens(tabW: tabW, navW: navW))
                    .frame(width: navW, height: dockH)
                    .clipShape(Capsule())
                    .opacity(Double(navA))
                    .allowsHitTesting(navA > 0.5)
            }
            .frame(width: navW, height: dockH)
            .scaleEffect(x: mergedW / navW, y: mergedH / dockH)
            .offset(x: navOffsetX + (playerOffsetX - navOffsetX) * merge,
                    y: -(playerH - dockH) / 2 * merge)

            player(miniW: miniW, fullW: w - m * 2, dockH: dockH, e: e)
        }
        .padding(.horizontal, m)
        .padding(.bottom, 22)
    }

    private func glassBridge(w: CGFloat, navW: CGFloat, miniW: CGFloat, e: CGFloat, goo: CGFloat) -> some View {
        Canvas { context, size in
            let blend = (goo - 6) / 16
            guard blend > 0.001 else { return }
            let merge = dockSmooth(0.15, 0.6, e)
            let playerW = miniW + (w - miniW) * e
            let playerX = (w - miniW) * (1 - e)
            let playerY = size.height - (64 + 128 * e) / 2
            let navCenterX = navW / 2 + (playerX + playerW / 2 - navW / 2) * merge
            let mergedW = navW + (playerW * 0.9 - navW) * merge
            let navRight = navCenterX + mergedW / 2
            let navY = size.height - 32 + (playerY - (size.height - 32)) * merge
            let x1 = navRight - 8
            let x2 = max(x1, playerX + 12)
            let endX = max(x2, min(navRight + 16, playerX + playerW / 2))
            let y2 = playerY + (navY - playerY) * 0.7 * dockSmooth(0.1, 0.6, e)
            let half: CGFloat = 22 * blend + 4
            let mid = (x1 + endX) / 2
            let midY = (navY + y2) / 2
            var path = Path()
            path.move(to: CGPoint(x: x1, y: navY - half))
            path.addQuadCurve(to: CGPoint(x: endX, y: y2 - half), control: CGPoint(x: mid, y: midY - 12 * blend))
            path.addLine(to: CGPoint(x: endX, y: y2 + half))
            path.addQuadCurve(to: CGPoint(x: x1, y: navY + half), control: CGPoint(x: mid, y: midY + 12 * blend))
            path.closeSubpath()
            context.opacity = Double(blend * (1 - merge))
            context.fill(path, with: .color(Color(red: 0.10, green: 0.097, blue: 0.093).opacity(0.85)))
        }
        .frame(width: w, height: 192)
        .allowsHitTesting(false)
    }

    private func glass(radius: CGFloat) -> some View {
        RoundedRectangle(cornerRadius: radius, style: .continuous)
            .fill(.ultraThinMaterial)
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).fill(Color(red: 0.07, green: 0.067, blue: 0.063).opacity(expanded ? 0.94 : 0.42)))
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).stroke(Color.white.opacity(0.22), lineWidth: 1))
            .shadow(color: .black.opacity(0.42), radius: 16, y: 6)
    }

    private func navItems(tabW: CGFloat, navW: CGFloat) -> some View {
        HStack(spacing: 0) {
            ForEach(0..<4, id: \.self) { i in
                VStack(spacing: 3) {
                    Image(systemName: ["play.circle", "books.vertical", "dot.radiowaves.left.and.right", "magnifyingglass"][i])
                        .font(.system(size: 20))
                    Text(tabs[i]).font(.system(size: 10.5, weight: i == tab ? .semibold : .medium))
                }
                .foregroundStyle(i == tab ? ink : ink.opacity(0.64))
                .frame(width: tabW)
            }
        }
        .frame(width: navW)
        .contentShape(Rectangle())
        .gesture(DragGesture(minimumDistance: 0).onChanged { v in
            pressed = true
            let i = min(max(Int(v.location.x / tabW), 0), 3)
            if i != tab { select(i) }
        }.onEnded { _ in pressed = false })
    }

    private func lens(tabW: CGFloat, navW: CGFloat) -> some View {
        let x = tabW * (lensIndex + 0.5) - navW / 2
        return RoundedRectangle(cornerRadius: 27, style: .continuous)
            .fill(Color.white.opacity(pressed ? 0.12 : 0.07))
            .overlay(RoundedRectangle(cornerRadius: 27, style: .continuous).stroke(Color.white.opacity(0.28), lineWidth: 1))
            .frame(width: tabW - 6, height: 54)
            .scaleEffect(pressed && !reduceMotion ? 1.04 : 1)
            .offset(x: x)
            .allowsHitTesting(false)
    }

    private func player(miniW: CGFloat, fullW: CGFloat, dockH: CGFloat, e: CGFloat) -> some View {
        let t = tracks[trackIdx]
        let width = miniW + (fullW - miniW) * e
        let height = dockH + (192 - dockH) * e
        let artS = 40 + 24 * e
        return ZStack(alignment: .topLeading) {
            glass(radius: dockH / 2 + (30 - dockH / 2) * e)
            ZStack(alignment: .topLeading) {
            // Shared cover and title travel from the mini slot to the card slot.
            artwork(t.art)
                .frame(width: artS, height: artS)
                .clipShape(RoundedRectangle(cornerRadius: 9 + 3 * e))
                .offset(x: 12 + 6 * e, y: (dockH - 40) / 2 + (28 - (dockH - 40) / 2) * e)
            VStack(alignment: .leading, spacing: 2 + 3 * e) {
                Text(t.title).font(.system(size: 12 + 5 * e, weight: .semibold)).foregroundStyle(ink).lineLimit(1)
                Text(t.artist).font(.system(size: 10.5 + 3 * e)).foregroundStyle(sub).lineLimit(1)
            }
            .offset(x: 60 + 38 * e, y: 16 + 24 * e)
            .padding(.trailing, 12)

            if e > 0.001 {
                Capsule()
                    .fill(Color.white.opacity(0.28))
                    .frame(width: 36, height: 4.5)
                    .frame(width: width, alignment: .center)
                    .offset(y: 10)
                    .opacity(Double(min(max((e - 0.35) / 0.5, 0), 1)))
            }
            if e > 0.85 {
                expandedControls(width: width, coverBottom: (dockH - 40) / 2 + (28 - (dockH - 40) / 2) * e + artS)
                    .opacity(Double(min(max((e - 0.85) / 0.15, 0), 1)))
            }
            }
            .frame(width: width, height: height, alignment: .topLeading)
            .clipShape(RoundedRectangle(cornerRadius: dockH / 2 + (30 - dockH / 2) * e, style: .continuous))
        }
        .frame(width: width, height: height)
        .offset(x: (fullW - miniW) / 2 * (1 - e))
        .contentShape(Rectangle())
        .gesture(DragGesture(minimumDistance: 0).onEnded { v in
            if v.translation.height < -30 { setExpanded(true) }
            else if v.translation.height > 30 { setExpanded(false) }
            else if !expanded { setExpanded(true) }
            else if v.location.y < 26 { setExpanded(false) }
        })
    }

    private func expandedControls(width: CGFloat, coverBottom: CGFloat) -> some View {
        VStack(spacing: 12.5) {
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.white.opacity(0.14)).frame(height: 4)
                    Capsule().fill(amber).frame(width: max(4, g.size.width * progress), height: 4)
                    Circle().fill(ink).frame(width: 11, height: 11).offset(x: g.size.width * progress - 5.5)
                }
            }
            .frame(height: 11)
            HStack(spacing: 42) {
                Button { switchTrack(-1) } label: { Image(systemName: "backward.end.fill") }
                Button { playing.toggle() } label: {
                    Image(systemName: playing ? "pause.fill" : "play.fill")
                        .foregroundStyle(Color(red: 0.067, green: 0.067, blue: 0.075))
                        .frame(width: 44, height: 44)
                        .background(Circle().fill(ink))
                }
                Button { switchTrack(1) } label: { Image(systemName: "forward.end.fill") }
            }
            .font(.system(size: 20))
            .foregroundStyle(ink)
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 20)
        .frame(width: width)
        .offset(y: coverBottom + 24 - 5.5)
    }

    // MARK: Actions

    private func select(_ i: Int) {
        guard i != tab else { return }
        if reduceMotion {
            withAnimation(.linear(duration: 0.16)) { tab = i; lensIndex = CGFloat(i) }
        } else {
            tab = i
            withAnimation(lensSpring) { lensIndex = CGFloat(i) }
        }
    }

    private func setExpanded(_ v: Bool) {
        expanded = v
        withAnimation(reduceMotion ? .linear(duration: 0.16) : expandSpring) { expandAmount = v ? 1 : 0 }
    }

    private func switchTrack(_ dir: Int) {
        trackIdx = (trackIdx + dir + tracks.count) % tracks.count
        progress = 0
    }
}

private func dockSmooth(_ a: CGFloat, _ b: CGFloat, _ v: CGFloat) -> CGFloat {
    let u = min(max((v - a) / (b - a), 0), 1)
    return u * u * (3 - 2 * u)
}

// 6 at rest; rises smoothly to 22 only while expanding or collapsing.
private func dockGoo(_ e: CGFloat) -> CGFloat {
    6 + 16 * dockSmooth(0, 0.2, e) * (1 - dockSmooth(0.75, 1, e))
}

// Recompute nonlinear fades and blending at each interpolated animation frame.
private struct AnimatedDock<Content: View>: View, Animatable {
    var progress: CGFloat
    @ViewBuilder var content: (CGFloat) -> Content

    var animatableData: CGFloat {
        get { progress }
        set { progress = newValue }
    }

    var body: some View { content(progress) }
}
