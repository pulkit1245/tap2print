package com.pulkit.tap2print.auth.dto;

import com.pulkit.tap2print.users.Role;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record RegisterRequest (
        @NotBlank @Email String email,
        @NotBlank @Size(min = 8,max = 72) String password,
        @NotBlank @Size(max = 100) String displayName,
        @NotNull Role role
        ){}
