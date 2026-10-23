package com.pulkit.tap2print.auth.dto;

import com.pulkit.tap2print.users.Role;

public record UserSummary(String id, String email, String displayName, Role role) {}