package com.calendories.server.net;

import org.apache.hc.client5.http.DnsResolver;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.List;
import java.util.function.Predicate;

public class PublicDnsResolver implements DnsResolver {

    public static class BlockedAddressException extends UnknownHostException {

        BlockedAddressException(String host) {
            super(host);
        }
    }

    public interface Lookup {

        InetAddress[] all(String host) throws UnknownHostException;
    }

    private final Predicate<InetAddress> allowed;
    private final Lookup lookup;

    PublicDnsResolver(Predicate<InetAddress> allowed, Lookup lookup) {
        this.allowed = allowed;
        this.lookup = lookup;
    }

    @Override
    public InetAddress[] resolve(String host) throws UnknownHostException {
        InetAddress[] addresses = lookup.all(host);
        if (addresses == null || addresses.length == 0) {
            throw new UnknownHostException(host);
        }
        if (!Arrays.stream(addresses).allMatch(allowed)) {
            throw new BlockedAddressException(host);
        }
        return addresses;
    }

    @Override
    public List<InetSocketAddress> resolve(String host, int port) throws UnknownHostException {
        return Arrays.stream(resolve(host)).map(address -> new InetSocketAddress(address, port)).toList();
    }

    @Override
    public String resolveCanonicalHostname(String host) throws UnknownHostException {
        resolve(host);
        return host;
    }
}
