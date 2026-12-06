package com.calendories.server.net;

import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.List;

public final class PublicAddresses {

    private record Range(byte[] prefix, int bits) {

        boolean contains(byte[] address) {
            if (address.length != prefix.length) {
                return false;
            }
            int fullBytes = bits / 8;
            for (int index = 0; index < fullBytes; index++) {
                if (address[index] != prefix[index]) {
                    return false;
                }
            }
            int restBits = bits % 8;
            if (restBits == 0) {
                return true;
            }
            int mask = 0xFF << (8 - restBits) & 0xFF;
            return (address[fullBytes] & mask) == (prefix[fullBytes] & mask);
        }
    }

    private static final List<Range> BLOCKED_IPV4 = List.of(
            range("0.0.0.0", 8),
            range("10.0.0.0", 8),
            range("100.64.0.0", 10),
            range("127.0.0.0", 8),
            range("169.254.0.0", 16),
            range("172.16.0.0", 12),
            range("192.0.0.0", 24),
            range("192.0.2.0", 24),
            range("192.88.99.0", 24),
            range("192.168.0.0", 16),
            range("198.18.0.0", 15),
            range("198.51.100.0", 24),
            range("203.0.113.0", 24),
            range("224.0.0.0", 4),
            range("240.0.0.0", 4));

    private static final List<Range> BLOCKED_IPV6 = List.of(
            range("::", 96),
            range("64:ff9b:1::", 48),
            range("100::", 64),
            range("2001::", 23),
            range("2001:db8::", 32),
            range("fc00::", 7),
            range("fe80::", 10),
            range("fec0::", 10),
            range("ff00::", 8));

    private static final Range MAPPED_IPV4 = new Range(new byte[]{0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -1, 0, 0, 0, 0}, 96);
    private static final Range NAT64 = range("64:ff9b::", 96);
    private static final Range SIX_TO_FOUR = range("2002::", 16);

    private PublicAddresses() {
    }

    public static boolean allowed(InetAddress address) {
        byte[] bytes = address.getAddress();
        if (address instanceof Inet4Address) {
            return allowedIpv4(bytes);
        }
        if (address instanceof Inet6Address) {
            if (MAPPED_IPV4.contains(bytes) || NAT64.contains(bytes)) {
                return allowedIpv4(Arrays.copyOfRange(bytes, 12, 16));
            }
            if (SIX_TO_FOUR.contains(bytes)) {
                return allowedIpv4(Arrays.copyOfRange(bytes, 2, 6));
            }
            return BLOCKED_IPV6.stream().noneMatch(range -> range.contains(bytes));
        }
        return false;
    }

    private static boolean allowedIpv4(byte[] bytes) {
        return BLOCKED_IPV4.stream().noneMatch(range -> range.contains(bytes));
    }

    private static Range range(String address, int bits) {
        try {
            return new Range(InetAddress.getByName(address).getAddress(), bits);
        } catch (UnknownHostException exception) {
            throw new IllegalArgumentException(address, exception);
        }
    }
}
