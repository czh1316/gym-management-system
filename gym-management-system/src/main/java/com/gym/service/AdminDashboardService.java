package com.gym.service;

import java.util.Map;

public interface AdminDashboardService {

    Map<String, Object> dashboard();

    Map<String, Object> analytics(Integer days, boolean refresh);
}
