package com.gym.mapper;

import com.gym.vo.FeedbackVO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;
import java.util.Map;

public interface FeedbackMapper {

    @Insert("""
            INSERT INTO member_feedback (member_id, category, content)
            VALUES (#{memberId}, #{category}, #{content})
            """)
    int insert(@Param("memberId") long memberId, @Param("category") String category, @Param("content") String content);

    List<FeedbackVO> findFeedback(Map<String, Object> query);

    long countFeedback(Map<String, Object> query);

    @Update("""
            UPDATE member_feedback
            SET reply = #{reply}, replied_at = NOW(), admin_id = #{adminId}
            WHERE id = #{id} AND reply IS NULL
            """)
    int replyIfPending(@Param("id") Long id, @Param("adminId") long adminId, @Param("reply") String reply);

    @Select("SELECT EXISTS(SELECT 1 FROM member_feedback WHERE id = #{id})")
    boolean exists(@Param("id") Long id);
}
