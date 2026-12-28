package com.gym.vo;

import lombok.Data;

import java.io.Serializable;

@Data
public class LoginUser implements Serializable {

    private static final long serialVersionUID = 1L;

    private Long id;
    private String role;
    private String name;
    private String account;
    private String title;
    private String memberNo;
    private String coachNo;
}
