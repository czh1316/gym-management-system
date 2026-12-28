package com.gym.mapper;

import com.gym.pojo.MemberCard;
import com.gym.pojo.MembershipPlan;
import com.gym.vo.MemberCardVO;
import com.gym.vo.PlanVO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;
import java.util.Map;

public interface CardMapper {

    List<PlanVO> findPlans();

    List<PlanVO> findActivePlans();

    PlanVO findPlanVO(@Param("id") Long id);

    @Select("SELECT * FROM membership_plan WHERE id = #{id}")
    MembershipPlan findPlanById(@Param("id") Long id);

    int insertPlan(MembershipPlan plan);

    int updatePlan(MembershipPlan plan);

    @Delete("DELETE FROM membership_plan WHERE id = #{id}")
    int deletePlan(@Param("id") Long id);

    @Select("SELECT COUNT(*) FROM member_card WHERE plan_id = #{planId}")
    long countCardsByPlan(@Param("planId") Long planId);

    /** 查询前校准：过期卡 -> EXPIRED（含已冻结但已过期的卡）。 */
    int refreshExpiredCards();

    /** 查询前校准：生效中的次卡次数用尽 -> EXHAUSTED。 */
    int refreshExhaustedCards();

    long countValidActiveCards(@Param("memberId") Long memberId);

    MemberCardVO findActiveCard(@Param("memberId") Long memberId);

    List<MemberCardVO> findCards(Map<String, Object> q);

    long countCards(Map<String, Object> q);

    List<MemberCardVO> findCardsByMember(@Param("memberId") Long memberId);

    @Select("SELECT * FROM member_card WHERE id = #{id}")
    MemberCard findCardById(@Param("id") Long id);

    @Select("SELECT * FROM member_card WHERE id = #{id} FOR UPDATE")
    MemberCard findCardByIdForUpdate(@Param("id") Long id);

    MemberCardVO findCardVO(@Param("id") Long id);

    int insertCard(MemberCard card);

    @Update("UPDATE member_card SET status = #{status}, updated_at = NOW() WHERE id = #{id}")
    int updateCardStatus(@Param("id") Long id, @Param("status") String status);

    @Update("UPDATE member_card SET status = #{status}, updated_at = NOW() WHERE source_order_no = #{orderNo}")
    int updateCardStatusByOrder(@Param("orderNo") String orderNo, @Param("status") String status);
}
