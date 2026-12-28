package com.gym.pojo;

import lombok.Data;
import lombok.ToString;

import java.time.LocalDateTime;

@Data
public class Admin {

    private Long id;
    private String username;
    @ToString.Exclude
    private String passwordHash;
    private String name;
    private String role;
    private LocalDateTime createdAt;
}
