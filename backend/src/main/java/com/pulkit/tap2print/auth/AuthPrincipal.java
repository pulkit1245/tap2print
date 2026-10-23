package com.pulkit.tap2print.auth;

import com.pulkit.tap2print.users.Role;

public record AuthPrincipal(String userId, Role role) {
}
