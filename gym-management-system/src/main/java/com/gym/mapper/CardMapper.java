package com.gym.mapper;

import com.gym.pojo.MemberCard;
import com.gym.pojo.MembershipPlan;
import com.gym.vo.MemberCardVO;
import com.gym.vo.PlanVO;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.util.Map;

public interface CardMapper {

    List<PlanVO> findPlans();

    List<PlanVO> findActivePlans();

    PlanVO findPlanVO(@Param("id") Long id);

    MembershipPlan findPlanById(@Param("id") Long id);

    int insertPlan(MembershipPlan plan);

    int updatePlan(MembershipPlan plan);

    int deletePlan(@Param("id") Long id);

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

    MemberCard findCardById(@Param("id") Long id);

    MemberCard findCardByIdForUpdate(@Param("id") Long id);

    MemberCardVO findCardVO(@Param("id") Long id);

    int insertCard(MemberCard card);

    int updateCardStatus(@Param("id") Long id, @Param("status") String status);

    int updateCardStatusByOrder(@Param("orderNo") String orderNo, @Param("status") String status);
}
