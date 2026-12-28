package com.gym.config;

import com.gym.cache.AnalyticsCache;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import redis.clients.jedis.DefaultJedisClientConfig;
import redis.clients.jedis.HostAndPort;
import redis.clients.jedis.JedisPool;
import redis.clients.jedis.JedisPoolConfig;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "gym.redis.enabled", havingValue = "true")
public class RedisConfig {

    @Bean
    AnalyticsCache analyticsCache(ObjectMapper json,
                                  @Value("${gym.redis.host}") String host,
                                  @Value("${gym.redis.port}") int port,
                                  @Value("${gym.redis.password}") String password,
                                  @Value("${gym.redis.prefix}") String prefix) {
        var config = new JedisPoolConfig();
        config.setMaxWait(Duration.ofMillis(250));
        var client = DefaultJedisClientConfig.builder().timeoutMillis(300);
        if (!password.isEmpty()) client.password(password);
        var pool = new JedisPool(config, new HostAndPort(host, port), client.build());
        return new AnalyticsCache(pool, json, prefix + ":analytics:v1:");
    }
}
