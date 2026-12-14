import SwiftUI

// Lightweight block-level Markdown renderer styled in Flow's design language.
// Handles headings (#..###), bullet & numbered lists, task items (- [ ] / - [x]),
// blockquotes (>), fenced code blocks (```), horizontal rules (---), and inline formatting.
struct MarkdownBlockView: View {
    let text: String
    var font: Font = .callout

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(Array(parse(text).enumerated()), id: \.offset) { _, block in
                switch block {
                case .heading(let level, let content):
                    Text(inline(content))
                        .font(level == 1 ? .headline : level == 2 ? .subheadline.weight(.semibold) : .callout.weight(.semibold))
                        .foregroundStyle(Theme.ink)
                        .padding(.top, level == 1 ? 4 : 2)
                case .paragraph(let content):
                    Text(inline(content))
                        .font(font)
                        .foregroundStyle(Theme.ink)
                        .tint(Theme.accent)
                        .fixedSize(horizontal: false, vertical: true)
                case .bullet(let content):
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Circle()
                            .fill(Theme.accent)
                            .frame(width: 5, height: 5)
                            .offset(y: -2)
                        Text(inline(content))
                            .font(font)
                            .foregroundStyle(Theme.ink)
                            .tint(Theme.accent)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.leading, 4)
                case .numbered(let prefix, let content):
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(prefix)
                            .font(.footnote.weight(.semibold).monospacedDigit())
                            .foregroundStyle(Theme.muted)
                            .frame(minWidth: 18, alignment: .trailing)
                        Text(inline(content))
                            .font(font)
                            .foregroundStyle(Theme.ink)
                            .tint(Theme.accent)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                case .task(let done, let content):
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Image(systemName: done ? "checkmark.square.fill" : "square")
                            .font(.footnote)
                            .foregroundStyle(done ? Theme.accent : Theme.faint)
                        Text(inline(content))
                            .font(font)
                            .strikethrough(done, color: Theme.faint)
                            .foregroundStyle(done ? Theme.muted : Theme.ink)
                            .tint(Theme.accent)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.leading, 2)
                case .quote(let content):
                    HStack(alignment: .top, spacing: 10) {
                        RoundedRectangle(cornerRadius: 1.5)
                            .fill(Theme.green)
                            .frame(width: 3)
                        Text(inline(content))
                            .font(font)
                            .foregroundStyle(Theme.muted)
                            .tint(Theme.accent)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.vertical, 2)
                case .code(let code):
                    ScrollView(.horizontal, showsIndicators: false) {
                        Text(code)
                            .font(.footnote.monospaced())
                            .foregroundStyle(Theme.ink)
                            .textSelection(.enabled)
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .background(Theme.bg, in: .rect(cornerRadius: Theme.corner))
                    .overlay(RoundedRectangle(cornerRadius: Theme.corner).strokeBorder(Theme.line))
                case .rule:
                    Rectangle()
                        .fill(Theme.line)
                        .frame(height: 1)
                        .padding(.vertical, 4)
                }
            }
        }
        .textSelection(.enabled)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private enum Block {
        case heading(Int, String)
        case paragraph(String)
        case bullet(String)
        case numbered(String, String)
        case task(Bool, String)
        case quote(String)
        case code(String)
        case rule
    }

    private func inline(_ s: String) -> AttributedString {
        (try? AttributedString(markdown: s, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(s)
    }

    private func parse(_ raw: String) -> [Block] {
        var blocks: [Block] = []
        var paragraphLines: [String] = []
        var inCode = false
        var codeLines: [String] = []

        func flushParagraph() {
            if !paragraphLines.isEmpty {
                blocks.append(.paragraph(paragraphLines.joined(separator: "\n")))
                paragraphLines = []
            }
        }

        let lines = raw.components(separatedBy: .newlines)
        for line in lines {
            let trimmed = line.trimmingCharacters(in: .whitespaces)

            if trimmed.hasPrefix("```") {
                flushParagraph()
                if inCode {
                    blocks.append(.code(codeLines.joined(separator: "\n")))
                    codeLines = []
                    inCode = false
                } else {
                    inCode = true
                }
                continue
            }

            if inCode {
                codeLines.append(line)
                continue
            }

            if trimmed.isEmpty {
                flushParagraph()
                continue
            }

            if trimmed == "---" || trimmed == "***" || trimmed == "___" {
                flushParagraph()
                blocks.append(.rule)
                continue
            }

            if trimmed.hasPrefix("### ") {
                flushParagraph()
                blocks.append(.heading(3, String(trimmed.dropFirst(4))))
            } else if trimmed.hasPrefix("## ") {
                flushParagraph()
                blocks.append(.heading(2, String(trimmed.dropFirst(3))))
            } else if trimmed.hasPrefix("# ") {
                flushParagraph()
                blocks.append(.heading(1, String(trimmed.dropFirst(2))))
            } else if trimmed.hasPrefix("- [x] ") || trimmed.hasPrefix("- [X] ") {
                flushParagraph()
                blocks.append(.task(true, String(trimmed.dropFirst(6))))
            } else if trimmed.hasPrefix("- [ ] ") {
                flushParagraph()
                blocks.append(.task(false, String(trimmed.dropFirst(6))))
            } else if trimmed.hasPrefix("- ") || trimmed.hasPrefix("* ") {
                flushParagraph()
                blocks.append(.bullet(String(trimmed.dropFirst(2))))
            } else if trimmed.hasPrefix("> ") {
                flushParagraph()
                blocks.append(.quote(String(trimmed.dropFirst(2))))
            } else if let dot = trimmed.firstIndex(of: "."), dot > trimmed.startIndex,
                      trimmed[..<dot].allSatisfy(\.isNumber),
                      trimmed.index(after: dot) < trimmed.endIndex,
                      trimmed[trimmed.index(after: dot)] == " " {
                flushParagraph()
                let prefix = String(trimmed[...dot])
                let rest = String(trimmed[trimmed.index(dot, offsetBy: 2)...])
                blocks.append(.numbered(prefix, rest))
            } else {
                paragraphLines.append(line)
            }
        }

        if inCode && !codeLines.isEmpty {
            blocks.append(.code(codeLines.joined(separator: "\n")))
        }
        flushParagraph()
        return blocks
    }
}
