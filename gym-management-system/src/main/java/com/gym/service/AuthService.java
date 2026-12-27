package com.gym.service;

import com.gym.dto.Requests;
import com.gym.vo.LoginUser;

public interface AuthService {

    LoginUser login(Requests.LoginRequest request);

    LoginUser register(Requests.RegisterRequest request);
}
