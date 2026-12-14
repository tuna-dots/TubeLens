package kr.tubelens.player;

import java.net.URI;
import java.util.Locale;
import java.util.Objects;

record ApiEndpoint(ApiProvider provider, String base) {
    ApiEndpoint {
        Objects.requireNonNull(provider);
        if (provider == ApiProvider.CUSTOM) base = customBase(base);
        else if (!provider.base.equals(base)) throw new IllegalArgumentException("Invalid API endpoint");
    }

    static ApiEndpoint preset(ApiProvider provider) {
        return new ApiEndpoint(provider, provider.base);
    }

    String scope() {
        return provider.name() + " " + base;
    }

    static ApiEndpoint fromScope(String scope) {
        int separator = scope.indexOf(' ');
        if (separator < 1) throw new IllegalArgumentException("Invalid API endpoint");
        ApiEndpoint endpoint = new ApiEndpoint(ApiProvider.valueOf(scope.substring(0, separator)), scope.substring(separator + 1));
        if (!scope.equals(endpoint.scope())) throw new IllegalArgumentException("Invalid API endpoint");
        return endpoint;
    }

    private static String customBase(String input) {
        if (input == null || input.length() > 512 || input.chars().anyMatch(Character::isISOControl))
            throw new IllegalArgumentException("Invalid API base URL");
        URI url;
        try {
            url = new URI(input.trim());
        } catch (java.net.URISyntaxException e) {
            throw new IllegalArgumentException("Invalid API base URL");
        }
        String host = url.getHost();
        int port = url.getPort();
        String path = url.getRawPath();
        if (!"https".equalsIgnoreCase(url.getScheme()) || host == null || host.endsWith(".")
            || url.getRawUserInfo() != null || url.getRawQuery() != null || url.getRawFragment() != null
            || !url.getRawAuthority().equalsIgnoreCase(host + (port == -1 ? "" : ":" + port))
            || port == 0 || port > 65535 || !path.matches("(?:/[A-Za-z0-9._~-]+)*/?")
            || path.matches(".*(?:^|/)\\.{1,2}(?:/|$).*"))
            throw new IllegalArgumentException("Invalid API base URL");
        host = host.toLowerCase(Locale.ROOT);
        int domainSeparator = host.lastIndexOf('.');
        if (domainSeparator < 0 || !host.substring(domainSeparator + 1).matches("[a-z][a-z0-9-]*")
            || host.matches(".*\\.(?:local|lan|internal|localhost|home|onion)"))
            throw new IllegalArgumentException("Invalid API base URL");
        if (path.endsWith("/")) path = path.substring(0, path.length() - 1);
        String route = path.toLowerCase(Locale.ROOT);
        if (route.endsWith("/chat/completions") || route.endsWith("/models"))
            throw new IllegalArgumentException("Invalid API base URL");
        return "https://" + host + (port == -1 || port == 443 ? "" : ":" + port) + path + "/";
    }
}
