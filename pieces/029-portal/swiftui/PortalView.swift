import SwiftUI

// Lumen 029 · Portal — SwiftUI port
// Source only: not compiled, not run on a device or simulator.
//
// Matches the 029 polish spec:
// - Podcast episode view (Slow Hours · Episode 12, Hosted by Mara Lin, 18:24 / 48:00)
// - Four dock sheets: Queue, Save, Download, Share
// - Opaque obsidian sheet (#18181B, radius 28), 56pt option rows
// - Warm-white confirm CTA (#F3F1EC fill, #111113 ink), single #FFB547 check dot
// - Curved funnel geometry (lead 0.55, cubic Bezier edges 0.15/0.92, 1pt 10% white contour)
// - Open/close spring: response 0.53, dampingFraction 0.93 (140/22)
// - Icon recoil spring: response 0.32, dampingFraction 0.67 (380/26)
// - Respects accessibilityReduceMotion (12pt fade transition)

public enum PortalDockKey: String, CaseIterable, Identifiable {
    case queue, save, download, share
    public var id: String { rawValue }

    var symbolName: String {
        switch self {
        case .queue: return "text.badge.plus"
        case .save: return "bookmark"
        case .download: return "arrow.down.to.line"
        case .share: return "square.and.arrow.up"
        }
    }

    var kicker: String { "Slow Hours · Ep. 12" }

    var title: String {
        switch self {
        case .queue: return "Add to Queue"
        case .save: return "Save Episode"
        case .download: return "Download"
        case .share: return "Share"
        }
    }

    var confirmLabel: String {
        switch self {
        case .queue: return "Add"
        case .save: return "Save"
        case .download: return "Download"
        case .share: return "Share"
        }
    }

    var doneLabel: String {
        switch self {
        case .queue: return "Added"
        case .save: return "Saved"
        case .download: return "Downloading"
        case .share: return "Link Ready"
        }
    }

    var options: [(String, String)] {
        switch self {
        case .queue: return [("Play Next", "Starts after this episode"), ("Play Last", "Added to end of Up Next"), ("Replace Queue", "Clear 4 queued episodes")]
        case .save: return [("Favorites", "14 episodes"), ("Commute", "6 episodes"), ("Weekend", "9 episodes")]
        case .download: return [("Standard · 32 MB", "128 kbps · AAC"), ("High · 64 MB", "256 kbps · AAC"), ("Audio Only", "Compact · 18 MB")]
        case .share: return [("Copy Link", "Anyone with the link can listen"), ("Start at 18:24", "Jump straight to this moment"), ("Send to a Friend", "Private episode link")]
        }
    }
}

/// Curved funnel silhouette matching the Web 24x24 Bezier mesh (lead 0.55, handles 0.15/0.92).
private struct FunnelShape: Shape {
    var progress: CGFloat
    var anchorXRatio: CGFloat

    var animatableData: CGFloat {
        get { progress }
        set { progress = newValue }
    }

    private func ease(_ t: CGFloat) -> CGFloat {
        let c = min(1, max(0, t))
        return c * c * (3 - 2 * c)
    }

    private func bez(_ a: CGFloat, _ b: CGFloat, _ t: CGFloat, _ c1: CGFloat, _ c2: CGFloat) -> CGFloat {
        let mt = 1 - t
        return mt*mt*mt*a + 3*mt*mt*t*c1 + 3*mt*t*t*c2 + t*t*t*b
    }

    func path(in rect: CGRect) -> Path {
        let s = 1 - min(1, max(0, progress))
        let lead: CGFloat = 0.55
        let ix0 = rect.width * anchorXRatio - 20
        let ix1 = rect.width * anchorXRatio + 20
        let iyTop = rect.height + 24
        let iyBot = rect.height + 52
        let steps = 24
        var leftPts: [CGPoint] = []
        var rightPts: [CGPoint] = []
        for j in 0...steps {
            let v = CGFloat(j) / CGFloat(steps)
            let tv = min(1, max(0, s * (1 + lead) - (1 - v) * lead))
            let e = ease(tv)
            let y = (v * rect.height) * (1 - e) + (iyTop + (iyBot - iyTop) * v) * e
            let lx = bez(0, ix0, e, ix0 * 0.15, ix0 * 0.92)
            let rx = bez(rect.width, ix1, e, rect.width + (ix1 - rect.width) * 0.15, rect.width + (ix1 - rect.width) * 0.92)
            leftPts.append(CGPoint(x: lx, y: y))
            rightPts.append(CGPoint(x: rx, y: y))
        }
        var path = Path()
        if let first = leftPts.first { path.move(to: first) }
        for pt in rightPts { path.addLine(to: pt) }
        for pt in leftPts.reversed() { path.addLine(to: pt) }
        path.closeSubpath()
        return path
    }
}

private struct PortalRecordingFrame {
    var progress: Double
    var key: PortalDockKey
    var selected: Int
    var opening: Bool
}

private func portalRecordingFrame(_ time: Double) -> PortalRecordingFrame {
    let dt = 1.0 / 240.0
    let count = Int(((7.5 + max(0, time)) / dt).rounded())
    var p = 0.0, v = 0.0, target = 0.0
    var key = PortalDockKey.save
    var selected = 0
    var catchPending = false
    var previousCycle = -1
    var previous = -1.0
    for i in 1...count {
        let sim = Double(i) * dt
        let cycle = Int(floor(sim / 7.5))
        let u = sim - Double(cycle) * 7.5
        let before = cycle == previousCycle ? previous : -0.000001
        previousCycle = cycle
        previous = u
        func crossed(_ mark: Double) -> Bool { before < mark && u >= mark }
        if crossed(0.80) { selected = 1 }
        if u >= 1.30 && u < 1.85 {
            let t = min(1, max(0, (u - 1.30) / 0.55))
            p = 1 - 0.45 * t * t * (3 - 2 * t)
            v = 0
        } else {
            if crossed(1.85) { target = 1 }
            if crossed(3.40) { target = 0; catchPending = true }
            if catchPending && p <= 0.40 { target = 1; catchPending = false }
            if crossed(4.90) { target = 0 }
            if crossed(5.60) { key = .share; target = 1 }
            if crossed(6.40) { target = 0 }
            if crossed(7.38) { key = .save; selected = 0; target = 1 }
            let steps = Int(ceil(dt / 0.004))
            let h = dt / Double(steps)
            for _ in 0..<steps {
                v += (-140 * (p - target) - 22 * v) * h
                p += v * h
            }
            if abs(p - target) < 0.0015 && abs(v) < 0.02 {
                p = target
                v = 0
            }
        }
    }
    return PortalRecordingFrame(progress: p, key: key, selected: selected, opening: target == 1)
}

public struct PortalView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var activeKey: PortalDockKey = .save
    @State private var progress: CGFloat = 0
    @State private var isOpening = false
    @State private var selectedIndex: [PortalDockKey: Int] = [.queue: 0, .save: 0, .download: 0, .share: 0]
    @State private var confirmed = false
    @State private var iconScale: [PortalDockKey: CGFloat] = [.queue: 1, .save: 1, .download: 1, .share: 1]

    private let bgOuter = Color(red: 0.039, green: 0.039, blue: 0.043)
    private let bgDevice = Color(red: 0.027, green: 0.027, blue: 0.031)
    private let sheetBg = Color(red: 0.094, green: 0.094, blue: 0.106)
    private let ink = Color(red: 0.953, green: 0.945, blue: 0.925)
    private let muted = Color(red: 0.384, green: 0.380, blue: 0.365)
    private let amber = Color(red: 1.0, green: 0.710, blue: 0.278)

    private let sheetSpring = Animation.spring(response: 0.53, dampingFraction: 0.93)
    private let recoilSpring = Animation.spring(response: 0.32, dampingFraction: 0.67)

    private let recTime: Double?


    /// Supply recTime (seconds, 0...7.5) for a deterministic recording frame.
    public init(recTime: Double? = nil) {
        self.recTime = recTime
        if let recTime = recTime {
            let frame = portalRecordingFrame(recTime)
            _activeKey = State(initialValue: frame.key)
            _progress = State(initialValue: CGFloat(frame.progress))
            _isOpening = State(initialValue: frame.opening)
            _selectedIndex = State(initialValue: [.queue: 0, .save: frame.selected, .download: 0, .share: 0])
        }
    }

    private func anchorRatio(for key: PortalDockKey) -> CGFloat {
        switch key {
        case .queue: return 0.24
        case .save: return 0.41
        case .download: return 0.59
        case .share: return 0.76
        }
    }

    private func pulse(_ key: PortalDockKey) {
        guard !reduceMotion else { return }
        withAnimation(recoilSpring) { iconScale[key] = 0.88 }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.09) {
            withAnimation(recoilSpring) { iconScale[key] = 1.0 }
        }
    }

    private func open(_ key: PortalDockKey) {
        activeKey = key
        isOpening = true
        pulse(key)
        withAnimation(reduceMotion ? .easeOut(duration: 0.22) : sheetSpring) { progress = 1 }
    }

    private func close() {
        isOpening = false
        withAnimation(reduceMotion ? .easeOut(duration: 0.22) : sheetSpring) { progress = 0 }
        pulse(activeKey)
    }

    private func reverseMidFlight() {
        if isOpening { close() } else { open(activeKey) }
    }

    public var body: some View {
        Group {
            content
        }
        .onChange(of: recTime) { newValue in applyRecording(newValue) }
        .transaction { transaction in
            if recTime != nil {
                transaction.animation = nil
                transaction.disablesAnimations = true
            }
        }
    }

    private func applyRecording(_ time: Double?) {
        guard let time = time else { return }
        let frame = portalRecordingFrame(time)
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) {
            activeKey = frame.key
            progress = CGFloat(frame.progress)
            isOpening = frame.opening
            selectedIndex = [.queue: 0, .save: frame.selected, .download: 0, .share: 0]
            confirmed = false
            iconScale = [.queue: 1, .save: 1, .download: 1, .share: 1]
        }
    }

    private var content: some View {
        ZStack {
            bgOuter.ignoresSafeArea()
            ZStack(alignment: .bottom) {
                // Podcast episode screen
                VStack(alignment: .leading, spacing: 18) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("PODCAST · EPISODE 12").font(.system(size: 11, weight: .semibold)).tracking(0.9).foregroundStyle(muted)
                            Text("Slow Hours").font(.system(size: 22, weight: .semibold)).foregroundStyle(ink)
                        }
                        Spacer()
                        Text("48 min").font(.system(size: 11.5)).foregroundStyle(Color.white.opacity(0.62))
                            .padding(.horizontal, 10).padding(.vertical, 5)
                            .background(Capsule().fill(Color.white.opacity(0.03)).overlay(Capsule().stroke(Color.white.opacity(0.08))))
                    }
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("The Long Way Home").font(.system(size: 14, weight: .medium)).foregroundStyle(ink)
                                Text("Hosted by Mara Lin").font(.system(size: 11.5)).foregroundStyle(muted)
                            }
                            Spacer()
                            Text("18:24 / 48:00").font(.system(size: 12).monospacedDigit()).foregroundStyle(Color.white.opacity(0.6))
                        }
                        RoundedRectangle(cornerRadius: 6).fill(Color.white.opacity(0.06)).frame(height: 52)
                        HStack {
                            Text("1.0×"); Spacer(); Text("Sleep 30m"); Spacer(); Text("Chapters 6")
                        }.font(.system(size: 11).monospacedDigit()).foregroundStyle(muted)
                    }
                    .padding(16)
                    .background(RoundedRectangle(cornerRadius: 20).fill(Color.white.opacity(0.03)).overlay(RoundedRectangle(cornerRadius: 20).stroke(Color.white.opacity(0.07))))
                    VStack(alignment: .leading, spacing: 10) {
                        HStack { Text("UP NEXT"); Spacer(); Text("4 EPISODES") }.font(.system(size: 11, weight: .semibold)).tracking(0.8).foregroundStyle(muted)
                        ForEach([("The Quiet Room", "Episode 13 · 41 min", "Next"), ("Paper Cities", "Episode 14 · 52 min", "52m"), ("Night Shift", "Episode 15 · 37 min", "37m"), ("Open Water", "Episode 16 · 45 min", "45m")], id: \.0) { ep in
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(ep.0).font(.system(size: 14, weight: .medium)).foregroundStyle(ink)
                                    Text(ep.1).font(.system(size: 12)).foregroundStyle(muted)
                                }
                                Spacer()
                                Text(ep.2).font(.system(size: 11.5)).foregroundStyle(Color.white.opacity(0.6))
                            }
                            .padding(.vertical, 6)
                        }
                    }
                    Spacer()
                }
                .padding(.top, 52).padding(.horizontal, 20)
                .scaleEffect(reduceMotion ? 1 : 1 - 0.035 * progress)
                .brightness(reduceMotion ? 0 : -0.22 * progress)

                // Dimming scrim
                Color.black.opacity(0.58 * progress).ignoresSafeArea()
                    .allowsHitTesting(progress > 0.02)
                    .onTapGesture { close() }

                // Funnel sheet
                if progress > 0.005 {
                    sheetCard
                        .clipShape(FunnelShape(progress: reduceMotion ? 1 : progress, anchorXRatio: anchorRatio(for: activeKey)))
                        .overlay(FunnelShape(progress: reduceMotion ? 1 : progress, anchorXRatio: anchorRatio(for: activeKey)).stroke(Color.white.opacity(0.10), lineWidth: 1))
                        .offset(y: reduceMotion ? (1 - progress) * 12 : 0)
                        .opacity(Double(min(1, progress / 0.14)))
                        .padding(.horizontal, 12).padding(.bottom, 98)
                        .onTapGesture { if progress < 0.98 { reverseMidFlight() } }
                        .gesture(DragGesture(minimumDistance: 6).onChanged { g in
                            let delta = -g.translation.height / 320
                            progress = min(1.04, max(0, 1 + delta))
                        }.onEnded { g in
                            let commitClose = g.predictedEndTranslation.height > 150 || progress < 0.5
                            if commitClose { close() } else { open(activeKey) }
                        })
                }

                // Bottom dock
                HStack(spacing: 6) {
                    ForEach(PortalDockKey.allCases) { key in
                        Button { open(key) } label: {
                            Image(systemName: key.symbolName)
                                .font(.system(size: 18, weight: .medium))
                                .foregroundStyle(ink)
                                .frame(width: 52, height: 52)
                                .background(RoundedRectangle(cornerRadius: 19).fill(activeKey == key && progress > 0.5 ? Color.white.opacity(0.1) : .clear))
                                .scaleEffect(iconScale[key] ?? 1)
                        }
                    }
                }
                .padding(7)
                .background(RoundedRectangle(cornerRadius: 26).fill(sheetBg.opacity(0.92)).overlay(RoundedRectangle(cornerRadius: 26).stroke(Color.white.opacity(0.09))))
                .padding(.bottom, 22)
            }
            .frame(width: 376, height: 740)
            .background(bgDevice)
            .clipShape(RoundedRectangle(cornerRadius: 44))
            .overlay(RoundedRectangle(cornerRadius: 44).stroke(Color.white.opacity(0.085)))
        }
    }

    private var sheetCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            Capsule().fill(Color.white.opacity(0.18)).frame(width: 36, height: 5).frame(maxWidth: .infinity)
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(activeKey.kicker.uppercased()).font(.system(size: 11, weight: .semibold)).tracking(0.8).foregroundStyle(muted)
                    Text(activeKey.title).font(.system(size: 19, weight: .semibold)).foregroundStyle(ink)
                }
                Spacer()
                Button { close() } label: {
                    Image(systemName: "xmark").font(.system(size: 12, weight: .semibold)).foregroundStyle(Color.white.opacity(0.72))
                        .frame(width: 28, height: 28).background(Circle().fill(Color.white.opacity(0.07)))
                }
            }
            VStack(spacing: 6) {
                ForEach(Array(activeKey.options.enumerated()), id: \.offset) { idx, opt in
                    let isSelected = (selectedIndex[activeKey] ?? 0) == idx
                    Button { selectedIndex[activeKey] = idx } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(opt.0).font(.system(size: 14.5, weight: .medium)).foregroundStyle(ink)
                                Text(opt.1).font(.system(size: 12)).foregroundStyle(muted)
                            }
                            Spacer()
                            ZStack {
                                Circle().fill(isSelected ? amber : .clear).frame(width: 20, height: 20)
                                    .overlay(Circle().stroke(isSelected ? amber : Color.white.opacity(0.2), lineWidth: 1.5))
                                if isSelected { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)).foregroundStyle(Color(red: 0.102, green: 0.071, blue: 0.024)) }
                            }
                        }
                        .padding(.horizontal, 14).frame(height: 56)
                        .background(RoundedRectangle(cornerRadius: 16).fill(Color.white.opacity(0.035)))
                    }
                }
            }
            Button {
                confirmed = true
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                    confirmed = false
                    close()
                }
            } label: {
                Text(confirmed ? activeKey.doneLabel : activeKey.confirmLabel)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Color(red: 0.067, green: 0.067, blue: 0.075))
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .background(RoundedRectangle(cornerRadius: 16).fill(ink))
            }
        }
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 28).fill(sheetBg))
    }
}
