package com.gym.vo;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class BookingVO {

    private Long id;
    private String bookingNo;
    private String type;
    private Long memberId;
    private String memberName;
    private String memberNo;
    private String memberPhone;
    private String itemName;
    private String category;
    private Long coachId;
    private String coachName;
    private Long venueId;
    private String venueName;
    private LocalDateTime startTime;
    private LocalDateTime endTime;
    private String status;
    private String focus;
    private String note;
    private LocalDateTime createdAt;
}
