package com.gym.service;

import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.vo.EquipmentVO;
import com.gym.vo.MemberCardVO;
import com.gym.vo.PlanVO;
import com.gym.vo.VenueVO;

import java.util.List;
import java.util.Map;

/**
 * 管理员：会员卡套餐/已发行卡、场地、器械。
 */
public interface AdminCatalogService {

    List<PlanVO> listPlans();

    PlanVO createPlan(Requests.PlanRequest request);

    PlanVO updatePlan(Long id, Requests.PlanRequest request);

    void deletePlan(Long id);

    PageResult<MemberCardVO> listMemberCards(String keyword, String status, Long memberId, Integer page, Integer pageSize);

    MemberCardVO updateMemberCardStatus(Long id, String status);

    PageResult<VenueVO> listVenues(String keyword, String status, Integer page, Integer pageSize);

    List<Map<String, Object>> venueOptions();

    VenueVO createVenue(Requests.VenueRequest request);

    VenueVO updateVenue(Long id, Requests.VenueRequest request);

    void deleteVenue(Long id);

    PageResult<EquipmentVO> listEquipment(String keyword, String category, String status, Long venueId,
                                          Integer page, Integer pageSize);

    EquipmentVO createEquipment(Requests.EquipmentRequest request);

    EquipmentVO updateEquipment(Long id, Requests.EquipmentRequest request);

    EquipmentVO updateEquipmentStatus(Long id, String status);

    void deleteEquipment(Long id);
}
