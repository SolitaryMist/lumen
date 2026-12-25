// Lumen 026 — Tray (SwiftUI)
// Progressive bottom tray with adaptive height & corner radius morphing,
// single amber accent discipline, and interruptible pull-to-dismiss depth coupling.
// Source only: not compiled, not run on a device or emulator.

import SwiftUI

public struct TrayView: View {
    public enum Step: Int, CaseIterable {
        case select = 0
        case configure = 1
        case confirm = 2
        case done = 3

        var cornerRadius: CGFloat {
            switch self {
            case .select: return 28
            case .configure: return 30
            case .confirm: return 28
            case .done: return 26
            }
        }
    }

    public enum ActionKind: String, CaseIterable, Identifiable {
        case exportStems = "export"
        case listeningLink = "link"
        case studioPass = "pass"

        public var id: String { rawValue }

        var title: String {
            switch self {
            case .exportStems: return "Export Audio Stems"
            case .listeningLink: return "Create Listening Link"
            case .studioPass: return "Issue Studio Pass"
            }
        }

        var shortTitle: String {
            switch self {
            case .exportStems: return "Export Stems"
            case .listeningLink: return "Listening Link"
            case .studioPass: return "Studio Pass"
            }
        }

        var subtitle: String {
            switch self {
            case .exportStems: return "Lossless WAV or FLAC bundle"
            case .listeningLink: return "Private stream with expiry"
            case .studioPass: return "Signed lossless transfer key"
            }
        }

        var cta: String {
            switch self {
            case .exportStems: return "Export Now"
            case .listeningLink: return "Create Link"
            case .studioPass: return "Issue Pass"
            }
        }

        var doneTitle: String {
            switch self {
            case .exportStems: return "Master Exported"
            case .listeningLink: return "Link Ready"
            case .studioPass: return "Studio Pass Issued"
            }
        }

        var formats: [String] {
            switch self {
            case .exportStems: return ["WAV 24-bit", "FLAC", "ALAC"]
            case .listeningLink: return ["24 Hours", "7 Days", "No Expiry"]
            case .studioPass: return ["Single Use", "Team Key", "Archive"]
            }
        }

        var rates: [String] {
            switch self {
            case .exportStems: return ["48 kHz", "96 kHz"]
            case .listeningLink: return ["Lossless", "320 kbps"]
            case .studioPass: return ["Standard", "Verified"]
            }
        }

        var rateLabel: String {
            switch self {
            case .exportStems: return "Sample Rate"
            case .listeningLink: return "Stream Quality"
            case .studioPass: return "Trust Level"
            }
        }

        var toggleTitle: String {
            switch self {
            case .exportStems: return "True-Peak Limiter"
            case .listeningLink: return "Allow Stem Download"
            case .studioPass: return "Require Passkey"
            }
        }

        var toggleSub: String {
            switch self {
            case .exportStems: return "Ceiling at -1.0 dBTP"
            case .listeningLink: return "Recipients can save files"
            case .studioPass: return "Biometric check on claim"
            }
        }
    }

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var isOpen: Bool = true
    @State private var step: Step = .select
    @State private var action: ActionKind = .exportStems
    @State private var formatIndex: Int = 0
    @State private var rateIndex: Int = 0
    @State private var toggleOn: Bool = true
    @State private var dragOffset: CGFloat = 0

    // Exact spec spring: response 0.35, dampingFraction 0.88 (Web stiffness 340, damping 32, mass 1)
    private var traySpring: Animation {
        reduceMotion
            ? .easeOut(duration: 0.16)
            : .spring(response: 0.35, dampingFraction: 0.88, blendDuration: 0)
    }

    private let bgOuter = Color(red: 0.039, green: 0.043, blue: 0.051)
    private let bgTray = Color(red: 0.086, green: 0.094, blue: 0.125) // #161820
    private let textPrimary = Color(red: 0.957, green: 0.949, blue: 0.933) // #F4F2EE
    private let textDark = Color(red: 0.067, green: 0.071, blue: 0.086) // #111216
    private let textSecondary = Color(red: 0.573, green: 0.592, blue: 0.639)
    private let amber = Color(red: 1.0, green: 0.710, blue: 0.278) // #FFB547

    private var presence: CGFloat {
        guard isOpen else { return 0 }
        let dragFraction = dragOffset > 0 ? max(0, min(1, 1 - dragOffset / 340)) : 1
        return dragFraction
    }

    public init() {}

    public var body: some View {
        ZStack(alignment: .bottom) {
            bgOuter.ignoresSafeArea()

            appBackdrop
                .scaleEffect(reduceMotion ? 1.0 : (1.0 - presence * 0.07))
                .offset(y: reduceMotion ? 0 : (-presence * 8))
                .clipShape(RoundedRectangle(cornerRadius: presence * 24, style: .continuous))
                .brightness(-presence * 0.16)
                .saturation(Double(1.0 - presence * 0.85))
                .animation(traySpring, value: isOpen)

            if isOpen {
                Color.black
                    .opacity(Double(presence) * 0.44)
                    .ignoresSafeArea()
                    .onTapGesture { dismissTray() }

                traySurface
                    .padding(.horizontal, 12)
                    .padding(.bottom, 12)
                    .offset(y: dragOffset)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .gesture(dragGesture)
            }
        }
        .preferredColorScheme(.dark)
    }

    private var appBackdrop: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text("STUDIO · MASTER 04")
                        .font(.system(size: 11, weight: .semibold))
                        .tracking(0.8)
                        .foregroundStyle(textSecondary.opacity(0.75))
                    Text("Nocturne in D")
                        .font(.system(size: 20, weight: .semibold))
                        .foregroundStyle(textPrimary)
                }
                Spacer()
                Text("48 kHz · 24b")
                    .font(.system(size: 11, weight: .medium).monospacedDigit())
                    .foregroundStyle(textSecondary)
                    .padding(.horizontal, 9)
                    .padding(.vertical, 5)
                    .background(Color.white.opacity(0.05), in: Capsule())
            }

            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 12) {
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .fill(Color.white.opacity(0.08))
                        .frame(width: 54, height: 54)
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Nocturne in D (Final)")
                            .font(.system(size: 15.5, weight: .semibold))
                            .foregroundStyle(textPrimary)
                        Text("3 Stems · -14.0 LUFS")
                            .font(.system(size: 12))
                            .foregroundStyle(textSecondary)
                    }
                    Spacer()
                    Text("03:42")
                        .font(.system(size: 12, weight: .medium).monospacedDigit())
                        .foregroundStyle(textSecondary)
                }
            }
            .padding(15)
            .background(Color.white.opacity(0.035), in: RoundedRectangle(cornerRadius: 22, style: .continuous))

            VStack(spacing: 8) {
                stemRow("Rhodes Mk I", db: "-2.4 dB", warm: true)
                stemRow("Analog Sub Bass", db: "-4.1 dB", warm: false)
                stemRow("Tape Room Ambience", db: "-6.8 dB", warm: false)
            }

            Spacer()

            Button {
                withAnimation(traySpring) {
                    if step == .done { step = .select }
                    isOpen = true
                    dragOffset = 0
                }
            } label: {
                HStack(spacing: 9) {
                    Circle().fill(amber).frame(width: 7, height: 7)
                    Text("Share or Export")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(textPrimary)
                }
                .frame(maxWidth: .infinity)
                .frame(height: 50)
                .background(Color.white.opacity(0.08), in: Capsule())
            }
        }
        .padding(20)
        .background(
            LinearGradient(
                colors: [Color(red: 0.075, green: 0.086, blue: 0.114), Color(red: 0.055, green: 0.063, blue: 0.082)],
                startPoint: .top,
                endPoint: .bottom
            )
        )
    }

    private func stemRow(_ name: String, db: String, warm: Bool) -> some View {
        HStack {
            HStack(spacing: 10) {
                Circle()
                    .fill(warm && !isOpen ? amber : textPrimary.opacity(0.28))
                    .frame(width: 7, height: 7)
                Text(name)
                    .font(.system(size: 13.5, weight: .medium))
                    .foregroundStyle(textPrimary)
            }
            Spacer()
            Text(db)
                .font(.system(size: 12).monospacedDigit())
                .foregroundStyle(textSecondary)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 11)
        .background(Color.white.opacity(0.028), in: RoundedRectangle(cornerRadius: 15, style: .continuous))
    }

    private var traySurface: some View {
        VStack(spacing: 0) {
            Capsule()
                .fill(Color.white.opacity(0.22))
                .frame(width: 36, height: 4)
                .padding(.top, 9)
                .padding(.bottom, 10)

            ZStack {
                switch step {
                case .select:
                    stepSelectView
                        .transition(.opacity.combined(with: .scale(scale: 0.97)))
                case .configure:
                    stepConfigureView
                        .transition(.opacity.combined(with: .scale(scale: 0.97)))
                case .confirm:
                    stepConfirmView
                        .transition(.opacity.combined(with: .scale(scale: 0.97)))
                case .done:
                    stepDoneView
                        .transition(.opacity.combined(with: .scale(scale: 0.97)))
                }
            }
            .padding(.horizontal, 18)
            .padding(.bottom, 18)
        }
        .background(
            RoundedRectangle(cornerRadius: step.cornerRadius, style: .continuous)
                .fill(bgTray)
                .overlay(
                    RoundedRectangle(cornerRadius: step.cornerRadius, style: .continuous)
                        .strokeBorder(Color.white.opacity(0.10), lineWidth: 1)
                )
        )
        .shadow(color: .black.opacity(0.68), radius: 32, y: 16)
        .animation(traySpring, value: step)
    }

    private var stepSelectView: some View {
        VStack(spacing: 14) {
            HStack {
                Text("Share Master")
                    .font(.system(size: 16.5, weight: .semibold))
                    .foregroundStyle(textPrimary)
                Spacer()
                closeButton
            }
            VStack(spacing: 8) {
                ForEach(ActionKind.allCases) { item in
                    let isPrimary = item == .exportStems
                    Button {
                        withAnimation(traySpring) {
                            action = item
                            formatIndex = 0
                            rateIndex = 0
                            step = .configure
                        }
                    } label: {
                        HStack(spacing: 12) {
                            RoundedRectangle(cornerRadius: 11, style: .continuous)
                                .fill(isPrimary ? amber.opacity(0.10) : Color.white.opacity(0.06))
                                .frame(width: 36, height: 36)
                                .overlay(
                                    Image(systemName: item == .exportStems ? "arrow.down.to.line" : (item == .listeningLink ? "link" : "key"))
                                        .foregroundStyle(isPrimary ? amber : textPrimary)
                                )
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.title)
                                    .font(.system(size: 14, weight: .semibold))
                                    .foregroundStyle(textPrimary)
                                Text(item.subtitle)
                                    .font(.system(size: 12))
                                    .foregroundStyle(textSecondary)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(textSecondary.opacity(0.7))
                        }
                        .padding(12)
                        .background(Color.white.opacity(0.032), in: RoundedRectangle(cornerRadius: 17, style: .continuous))
                    }
                }
            }
        }
    }

    private var stepConfigureView: some View {
        VStack(spacing: 13) {
            HStack {
                backButton { step = .select }
                Text(action.shortTitle)
                    .font(.system(size: 16.5, weight: .semibold))
                    .foregroundStyle(textPrimary)
                Spacer()
                Text("2 / 3")
                    .font(.system(size: 11, weight: .semibold).monospacedDigit())
                    .foregroundStyle(textSecondary)
                closeButton
            }

            segmentedControl(title: "Format", items: action.formats, selection: $formatIndex)
            segmentedControl(title: action.rateLabel, items: action.rates, selection: $rateIndex)

            // Single amber accent on Step 1: True-Peak Limiter switch
            Toggle(isOn: $toggleOn) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(action.toggleTitle)
                        .font(.system(size: 13.5, weight: .medium))
                        .foregroundStyle(textPrimary)
                    Text(action.toggleSub)
                        .font(.system(size: 11.5))
                        .foregroundStyle(textSecondary)
                }
            }
            .tint(amber)
            .padding(12)
            .background(Color.white.opacity(0.032), in: RoundedRectangle(cornerRadius: 15, style: .continuous))

            primaryButton("Continue") {
                withAnimation(traySpring) { step = .confirm }
            }
        }
    }

    private var stepConfirmView: some View {
        VStack(spacing: 14) {
            HStack {
                backButton { step = .configure }
                Text("Confirm Transfer")
                    .font(.system(size: 16.5, weight: .semibold))
                    .foregroundStyle(textPrimary)
                Spacer()
                Text("3 / 3")
                    .font(.system(size: 11, weight: .semibold).monospacedDigit())
                    .foregroundStyle(textSecondary)
                closeButton
            }

            VStack(spacing: 10) {
                summaryRow("Action", value: action.shortTitle)
                summaryRow("Output", value: "\(action.formats[formatIndex]) · \(action.rates[rateIndex])")
                HStack {
                    Text(action.toggleTitle)
                        .font(.system(size: 13))
                        .foregroundStyle(textSecondary)
                    Spacer()
                    HStack(spacing: 6) {
                        Circle()
                            .fill(toggleOn ? amber : textSecondary)
                            .frame(width: 6, height: 6)
                        Text(toggleOn ? "Enabled" : "Off")
                            .font(.system(size: 13, weight: .medium))
                            .foregroundStyle(textPrimary)
                    }
                }
            }
            .padding(14)
            .background(Color.white.opacity(0.032), in: RoundedRectangle(cornerRadius: 17, style: .continuous))

            HStack(spacing: 10) {
                secondaryButton("Edit") {
                    withAnimation(traySpring) { step = .configure }
                }
                primaryButton(action.cta) {
                    withAnimation(traySpring) { step = .done }
                }
            }
        }
    }

    private var stepDoneView: some View {
        VStack(spacing: 12) {
            ZStack {
                Circle()
                    .fill(
                        RadialGradient(
                            colors: [amber.opacity(0.22), amber.opacity(0.08), amber.opacity(0)],
                            center: .center,
                            startRadius: 0,
                            endRadius: 88
                        )
                    )
                    .frame(width: 176, height: 176)

                Circle()
                    .fill(amber.opacity(0.14))
                    .frame(width: 50, height: 50)
                    .overlay(Circle().strokeBorder(amber.opacity(0.36), lineWidth: 1))
                    .overlay(Image(systemName: "checkmark").font(.system(size: 20, weight: .semibold)).foregroundStyle(amber))
            }
            .frame(height: 64)

            Text(action.doneTitle)
                .font(.system(size: 16.5, weight: .semibold))
                .foregroundStyle(textPrimary)

            Text("\(action.formats[formatIndex]) · \(action.rates[rateIndex])")
                .font(.system(size: 12.5).monospacedDigit())
                .foregroundStyle(textSecondary)

            HStack(spacing: 10) {
                secondaryButton("Start Over") {
                    withAnimation(traySpring) { step = .select }
                }
                primaryButton("Done") { dismissTray() }
            }
        }
    }

    private func segmentedControl(title: String, items: [String], selection: Binding<Int>) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.system(size: 11.5, weight: .medium))
                .foregroundStyle(textSecondary)
            HStack(spacing: 4) {
                ForEach(Array(items.enumerated()), id: \.offset) { idx, label in
                    Button {
                        withAnimation(traySpring) { selection.wrappedValue = idx }
                    } label: {
                        Text(label)
                            .font(.system(size: 12.5, weight: .medium))
                            .foregroundStyle(selection.wrappedValue == idx ? textPrimary : textSecondary)
                            .frame(maxWidth: .infinity)
                            .frame(height: 35)
                            .background(
                                RoundedRectangle(cornerRadius: 9, style: .continuous)
                                    .fill(selection.wrappedValue == idx ? Color(red: 0.157, green: 0.176, blue: 0.227) : .clear)
                            )
                    }
                }
            }
            .padding(4)
            .background(Color.black.opacity(0.28), in: RoundedRectangle(cornerRadius: 13, style: .continuous))
        }
    }

    private func summaryRow(_ key: String, value: String) -> some View {
        HStack {
            Text(key).font(.system(size: 13)).foregroundStyle(textSecondary)
            Spacer()
            Text(value).font(.system(size: 13, weight: .medium)).foregroundStyle(textPrimary)
        }
    }

    private func primaryButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 14.5, weight: .semibold))
                .foregroundStyle(textDark)
                .frame(maxWidth: .infinity)
                .frame(height: 46)
                .background(textPrimary, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
        }
    }

    private func secondaryButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 14, weight: .medium))
                .foregroundStyle(textPrimary)
                .frame(maxWidth: .infinity)
                .frame(height: 46)
                .background(Color.white.opacity(0.055), in: RoundedRectangle(cornerRadius: 15, style: .continuous))
        }
    }

    private var closeButton: some View {
        Button { dismissTray() } label: {
            Image(systemName: "xmark")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(textSecondary)
                .frame(width: 30, height: 30)
                .background(Color.white.opacity(0.06), in: Circle())
        }
    }

    private func backButton(action: @escaping () -> Void) -> some View {
        Button { withAnimation(traySpring) { action() } } label: {
            Image(systemName: "chevron.left")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(textSecondary)
                .frame(width: 30, height: 30)
                .background(Color.white.opacity(0.06), in: Circle())
        }
    }

    private var dragGesture: some Gesture {
        DragGesture(minimumDistance: 6)
            .onChanged { value in
                let dy = value.translation.height
                dragOffset = dy >= 0 ? dy : -pow(-dy, 0.72) * 1.35
            }
            .onEnded { value in
                let dy = value.translation.height
                let projected = value.predictedEndTranslation.height
                if dy > 100 || projected > 220 {
                    dismissTray()
                } else {
                    withAnimation(traySpring) { dragOffset = 0 }
                }
            }
    }

    private func dismissTray() {
        withAnimation(traySpring) {
            isOpen = false
            dragOffset = 0
        }
    }
}
