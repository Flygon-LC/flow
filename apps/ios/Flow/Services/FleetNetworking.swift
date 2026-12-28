import Darwin
import Foundation
import Network

// Non-isolated networking utilities for Fleet machine reachability and Wake-on-LAN.
enum FleetNetworking {
    // Probes a TCP endpoint and returns round-trip latency in milliseconds if reachable within timeout.
    nonisolated static func probeTCP(host: String, port: UInt16, timeoutSeconds: Double = 1.8) async -> Int? {
        let trimmed = host.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let nwPort = NWEndpoint.Port(rawValue: port) else { return nil }

        let start = ContinuousClock.now
        return await withCheckedContinuation { continuation in
            let queue = DispatchQueue(label: "com.flygonlc.flow.fleet.probe", qos: .userInitiated)
            let connection = NWConnection(host: NWEndpoint.Host(trimmed), port: nwPort, using: .tcp)
            let lock = NSLock()
            var finished = false

            func finish(_ ms: Int?) {
                lock.lock()
                guard !finished else {
                    lock.unlock()
                    return
                }
                finished = true
                lock.unlock()
                connection.stateUpdateHandler = nil
                connection.cancel()
                continuation.resume(returning: ms)
            }

            connection.stateUpdateHandler = { state in
                switch state {
                case .ready:
                    let elapsed = start.duration(to: .now)
                    let ms = max(1, Int(elapsed.components.seconds * 1000) + Int(elapsed.components.attoseconds / 1_000_000_000_000_000))
                    finish(ms)
                case .failed, .cancelled:
                    finish(nil)
                default:
                    break
                }
            }

            connection.start(queue: queue)
            queue.asyncAfter(deadline: .now() + timeoutSeconds) {
                finish(nil)
            }
        }
    }

    // Parses "AA:BB:CC:DD:EE:FF", "AA-BB-CC-DD-EE-FF", or "AABBCCDDEEFF" into 6 bytes.
    nonisolated static func parseMACAddress(_ raw: String) -> [UInt8]? {
        let hex = raw.filter { $0.isHexDigit }
        guard hex.count == 12 else { return nil }
        var bytes: [UInt8] = []
        bytes.reserveCapacity(6)
        var idx = hex.startIndex
        for _ in 0..<6 {
            let next = hex.index(idx, offsetBy: 2)
            guard let byte = UInt8(hex[idx..<next], radix: 16) else { return nil }
            bytes.append(byte)
            idx = next
        }
        return bytes
    }

    // Standard 102-byte Wake-on-LAN magic packet: 6x 0xFF followed by 16 repetitions of the 6-byte MAC.
    nonisolated static func buildMagicPacket(mac: [UInt8]) -> Data {
        var data = Data(repeating: 0xFF, count: 6)
        data.reserveCapacity(102)
        for _ in 0..<16 {
            data.append(contentsOf: mac)
        }
        return data
    }

    enum WakeError: LocalizedError {
        case invalidMAC
        case socketFailed(Int32)
        case sendFailed(Int32)

        var errorDescription: String? {
            switch self {
            case .invalidMAC: "Enter a valid MAC address (for example AA:BB:CC:DD:EE:FF)."
            case .socketFailed(let err): "Could not open UDP socket (errno \(err))."
            case .sendFailed(let err): "Could not send Wake-on-LAN packet (errno \(err))."
            }
        }
    }

    // Sends a Wake-on-LAN magic packet over UDP port 9 (and 7) to the LAN broadcast address.
    nonisolated static func sendWakeOnLAN(macAddress: String, localHostHint: String? = nil) async throws {
        guard let mac = parseMACAddress(macAddress) else { throw WakeError.invalidMAC }
        let packet = buildMagicPacket(mac: mac)
        let targets = broadcastTargets(localHostHint: localHostHint)

        try await Task.detached(priority: .userInitiated) {
            let fd = Darwin.socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP)
            guard fd >= 0 else { throw WakeError.socketFailed(errno) }
            defer { Darwin.close(fd) }

            var broadcast: Int32 = 1
            let optResult = setsockopt(fd, SOL_SOCKET, SO_BROADCAST, &broadcast, socklen_t(MemoryLayout<Int32>.size))
            guard optResult == 0 else { throw WakeError.socketFailed(errno) }

            var sentAny = false
            var lastErr: Int32 = 0

            for target in targets {
                for port: UInt16 in [9, 7] {
                    var addr = sockaddr_in()
                    addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
                    addr.sin_family = sa_family_t(AF_INET)
                    addr.sin_port = port.bigEndian
                    guard inet_pton(AF_INET, target, &addr.sin_addr) == 1 else { continue }

                    let sent = packet.withUnsafeBytes { rawBuf in
                        withUnsafePointer(to: &addr) { ptr in
                            ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) { sockPtr in
                                Darwin.sendto(fd, rawBuf.baseAddress, rawBuf.count, 0, sockPtr, socklen_t(MemoryLayout<sockaddr_in>.size))
                            }
                        }
                    }
                    if sent == packet.count {
                        sentAny = true
                    } else {
                        lastErr = errno
                    }
                }
            }

            if !sentAny {
                throw WakeError.sendFailed(lastErr)
            }
        }.value
    }

    // Includes global 255.255.255.255 plus a /24 subnet broadcast if localHostHint is an IPv4 address.
    nonisolated private static func broadcastTargets(localHostHint: String?) -> [String] {
        var targets = ["255.255.255.255"]
        if let hint = localHostHint?.trimmingCharacters(in: .whitespacesAndNewlines) {
            let parts = hint.split(separator: ".")
            if parts.count == 4, parts.allSatisfy({ Int($0).map { (0...255).contains($0) } ?? false }) {
                let subnet = "\(parts[0]).\(parts[1]).\(parts[2]).255"
                if !targets.contains(subnet) {
                    targets.insert(subnet, at: 0)
                }
            }
        }
        return targets
    }
}
