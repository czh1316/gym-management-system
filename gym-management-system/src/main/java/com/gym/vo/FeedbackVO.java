package com.gym.vo;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class FeedbackVO {

    private Long id;
    private String memberNo;
    private String memberName;
    private String category;
    private String content;
    private LocalDateTime createdAt;
    private String reply;
    private LocalDateTime repliedAt;
}
