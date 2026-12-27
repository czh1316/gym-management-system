package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.PageResult;
import com.gym.common.Params;
import com.gym.common.Rules;
import com.gym.dto.Requests;
import com.gym.mapper.CardMapper;
import com.gym.mapper.EquipmentMapper;
import com.gym.mapper.VenueMapper;
import com.gym.pojo.Equipment;
import com.gym.pojo.MemberCard;
import com.gym.pojo.MembershipPlan;
import com.gym.pojo.Venue;
import com.gym.service.AdminCatalogService;
import com.gym.vo.EquipmentVO;
import com.gym.vo.MemberCardVO;
import com.gym.vo.PlanVO;
import com.gym.vo.VenueVO;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 管理员：会员卡套餐、已发行会员卡、场地、器械。
 */
@Service
public class AdminCatalogServiceImpl implements AdminCatalogService {

    private final CardMapper cardMapper;
    private final VenueMapper venueMapper;
    private final EquipmentMapper equipmentMapper;

    public AdminCatalogServiceImpl(CardMapper cardMapper, VenueMapper venueMapper, EquipmentMapper equipmentMapper) {
        this.cardMapper = cardMapper;
        this.venueMapper = venueMapper;
        this.equipmentMapper = equipmentMapper;
    }

    // ==================== 会员卡套餐 ====================

    @Override
    public List<PlanVO> listPlans() {
        return cardMapper.findPlans();
    }

    @Override
    @Transactional
    public PlanVO createPlan(Requests.PlanRequest request) {
        MembershipPlan plan = buildPlan(request, null);
        cardMapper.insertPlan(plan);
        return cardMapper.findPlanVO(plan.getId());
    }

    @Override
    @Transactional
    public PlanVO updatePlan(Long id, Requests.PlanRequest request) {
        MembershipPlan existing = cardMapper.findPlanById(id);
        if (existing == null) {
            throw BusinessException.notFound("会员卡套餐不存在");
        }
        MembershipPlan plan = buildPlan(request, existing);
        plan.setId(id);
        cardMapper.updatePlan(plan);
        return cardMapper.findPlanVO(id);
    }

    @Override
    @Transactional
    public void deletePlan(Long id) {
        MembershipPlan existing = cardMapper.findPlanById(id);
        if (existing == null) {
            throw BusinessException.notFound("会员卡套餐不存在");
        }
        if (cardMapper.countCardsByPlan(id) > 0) {
            throw BusinessException.conflict("该卡种已有售出记录，建议停用");
        }
        cardMapper.deletePlan(id);
    }

    private MembershipPlan buildPlan(Requests.PlanRequest req, MembershipPlan existing) {
        if (req == null) {
            throw BusinessException.badRequest("请求参数不能为空");
        }
        String name = Params.requireText(req.name(), "套餐名称");
        if (name.length() > 100) {
            throw BusinessException.badRequest("套餐名称不能超过 100 个字符");
        }
        String cardType = Rules.requireIn(req.cardType(), Rules.PLAN_CARD_TYPES, "卡种类型");
        BigDecimal price = req.price();
        if (price == null) {
            throw BusinessException.badRequest("请填写套餐价格");
        }
        if (price.compareTo(BigDecimal.ZERO) < 0) {
            throw BusinessException.badRequest("套餐价格不能为负数");
        }
        if (price.compareTo(new BigDecimal("99999999.99")) > 0) {
            throw BusinessException.badRequest("套餐价格超出合理范围");
        }
        price = Rules.money(price);
        Integer durationDays = req.durationDays();
        if (durationDays == null || durationDays <= 0) {
            throw BusinessException.badRequest("有效期天数必须大于 0");
        }
        if (durationDays > 3650) {
            throw BusinessException.badRequest("有效期天数不能超过 3650 天");
        }
        Integer totalSessions = req.totalSessions();
        if ("DURATION".equals(cardType)) {
            totalSessions = null;
        } else {
            if (totalSessions == null || totalSessions <= 0) {
                throw BusinessException.badRequest("次卡总次数必须大于 0");
            }
            if (totalSessions > 1000) {
                throw BusinessException.badRequest("次卡总次数不能超过 1000");
            }
        }
        String description = Params.optionalText(req.description());
        if (description != null && description.length() > 500) {
            throw BusinessException.badRequest("套餐简介不能超过 500 个字符");
        }
        String benefits = Params.benefitsToText(req.benefits());
        if (benefits != null && benefits.length() > 4000) {
            throw BusinessException.badRequest("权益说明内容过长");
        }
        String color = Params.optionalText(req.color());
        if (color == null) {
            color = "#163E34";
        }
        if (color.length() > 20) {
            throw BusinessException.badRequest("主题色格式不正确");
        }
        String tag = Params.optionalText(req.tag());
        if (tag != null && tag.length() > 30) {
            throw BusinessException.badRequest("标签不能超过 30 个字符");
        }
        String fallbackStatus = existing == null ? "ACTIVE" : existing.getStatus();
        String status = Rules.optionalIn(req.status(), Rules.ACTIVE_INACTIVE, "套餐状态", fallbackStatus);
        boolean recommended = Boolean.TRUE.equals(req.recommended());
        Integer sortOrder = req.sortOrder() == null ? (existing == null ? 0 : existing.getSortOrder()) : req.sortOrder();

        MembershipPlan plan = new MembershipPlan();
        plan.setName(name);
        plan.setCardType(cardType);
        plan.setPrice(price);
        plan.setDurationDays(durationDays);
        plan.setTotalSessions(totalSessions);
        plan.setDescription(description);
        plan.setBenefits(benefits);
        plan.setColor(color);
        plan.setTag(tag);
        plan.setRecommended(recommended);
        plan.setStatus(status);
        plan.setSortOrder(sortOrder);
        return plan;
    }

    // ==================== 已发行会员卡 ====================

    @Override
    public PageResult<MemberCardVO> listMemberCards(String keyword, String status, Long memberId,
                                                    Integer page, Integer pageSize) {
        cardMapper.refreshExpiredCards();
        cardMapper.refreshExhaustedCards();
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        Map<String, Object> q = new HashMap<>();
        q.put("keyword", Params.trimToNull(keyword));
        q.put("status", Params.trimToNull(status));
        q.put("memberId", memberId);
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<MemberCardVO> items = cardMapper.findCards(q);
        long total = cardMapper.countCards(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    @Transactional
    public MemberCardVO updateMemberCardStatus(Long id, String status) {
        cardMapper.refreshExpiredCards();
        cardMapper.refreshExhaustedCards();
        MemberCard card = cardMapper.findCardByIdForUpdate(id);
        if (card == null) {
            throw BusinessException.notFound("会员卡不存在");
        }
        String target = Params.requireText(status, "会员卡状态");
        if (!"ACTIVE".equals(target) && !"FROZEN".equals(target)) {
            throw BusinessException.badRequest("会员卡状态仅支持 ACTIVE 或 FROZEN");
        }
        if (target.equals(card.getStatus())) {
            return cardMapper.findCardVO(id);
        }
        if (!"ACTIVE".equals(card.getStatus()) && !"FROZEN".equals(card.getStatus())) {
            throw BusinessException.conflict("仅生效中或已冻结的会员卡可切换状态，过期/用完/退款卡不可操作");
        }
        if ("ACTIVE".equals(target)) {
            boolean expired = card.getEndDate() == null || card.getEndDate().isBefore(LocalDate.now());
            boolean exhausted = "SESSION".equals(card.getCardType())
                    && (card.getRemainingSessions() == null || card.getRemainingSessions() <= 0);
            if (expired || exhausted) {
                throw BusinessException.conflict("该会员卡已过期或次数已用完，无法恢复生效");
            }
        }
        cardMapper.updateCardStatus(id, target);
        return cardMapper.findCardVO(id);
    }

    // ==================== 场地 ====================

    @Override
    public PageResult<VenueVO> listVenues(String keyword, String status, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        Map<String, Object> q = new HashMap<>();
        q.put("keyword", Params.trimToNull(keyword));
        q.put("status", Params.trimToNull(status));
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<VenueVO> items = venueMapper.findVenues(q);
        long total = venueMapper.countVenues(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    public List<Map<String, Object>> venueOptions() {
        return venueMapper.findOptions();
    }

    @Override
    @Transactional
    public VenueVO createVenue(Requests.VenueRequest request) {
        Venue venue = buildVenue(request, null);
        venueMapper.insert(venue);
        return venueMapper.findVenueVO(venue.getId());
    }

    @Override
    @Transactional
    public VenueVO updateVenue(Long id, Requests.VenueRequest request) {
        Venue existing = venueMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("场地不存在");
        }
        Venue venue = buildVenue(request, existing);
        venue.setId(id);
        if (!"ACTIVE".equals(venue.getStatus()) && venueMapper.countFutureNonCancelledByVenue(id) > 0) {
            throw BusinessException.conflict("该场地仍有排期课程，请先调整课程");
        }
        venueMapper.update(venue);
        return venueMapper.findVenueVO(id);
    }

    @Override
    @Transactional
    public void deleteVenue(Long id) {
        Venue existing = venueMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("场地不存在");
        }
        if (venueMapper.countClassesByVenue(id) > 0 || venueMapper.countEquipmentByVenue(id) > 0) {
            throw BusinessException.conflict("该场地已有课程或器械，无法删除");
        }
        venueMapper.deleteById(id);
    }

    private Venue buildVenue(Requests.VenueRequest req, Venue existing) {
        if (req == null) {
            throw BusinessException.badRequest("请求参数不能为空");
        }
        String name = Params.requireText(req.name(), "场地名称");
        if (name.length() > 100) {
            throw BusinessException.badRequest("场地名称不能超过 100 个字符");
        }
        String type = Rules.requireIn(req.type(), Rules.VENUE_TYPES, "场地类型");
        String location = Params.requireText(req.location(), "位置");
        if (location.length() > 100) {
            throw BusinessException.badRequest("位置不能超过 100 个字符");
        }
        Integer capacity = req.capacity();
        if (capacity == null || capacity <= 0) {
            throw BusinessException.badRequest("场地容量必须大于 0");
        }
        if (capacity > 1000) {
            throw BusinessException.badRequest("场地容量不能超过 1000");
        }
        String fallbackStatus = existing == null ? "ACTIVE" : existing.getStatus();
        String status = Rules.optionalIn(req.status(), Rules.VENUE_STATUSES, "场地状态", fallbackStatus);
        LocalTime openTime = Params.requireTime(req.openTime(), "开放时间");
        LocalTime closeTime = Params.requireTime(req.closeTime(), "关闭时间");
        if (!openTime.isBefore(closeTime)) {
            throw BusinessException.badRequest("开放时间必须早于关闭时间");
        }
        String description = Params.optionalText(req.description());
        if (description != null && description.length() > 500) {
            throw BusinessException.badRequest("场地简介不能超过 500 个字符");
        }
        Venue venue = new Venue();
        venue.setName(name);
        venue.setType(type);
        venue.setLocation(location);
        venue.setCapacity(capacity);
        venue.setStatus(status);
        venue.setOpenTime(openTime);
        venue.setCloseTime(closeTime);
        venue.setDescription(description);
        return venue;
    }

    // ==================== 器械 ====================

    @Override
    public PageResult<EquipmentVO> listEquipment(String keyword, String category, String status, Long venueId,
                                                 Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        Map<String, Object> q = new HashMap<>();
        q.put("keyword", Params.trimToNull(keyword));
        q.put("category", Params.trimToNull(category));
        q.put("status", Params.trimToNull(status));
        q.put("venueId", venueId);
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<EquipmentVO> items = equipmentMapper.findEquipment(q);
        long total = equipmentMapper.countEquipment(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    @Transactional
    public EquipmentVO createEquipment(Requests.EquipmentRequest request) {
        Equipment equipment = buildEquipment(request, null);
        int next = equipmentMapper.maxSeq() + 1;
        equipment.setEquipmentNo("EQ" + Rules.padNumber(next, 3));
        equipmentMapper.insert(equipment);
        return equipmentMapper.findEquipmentVO(equipment.getId());
    }

    @Override
    @Transactional
    public EquipmentVO updateEquipment(Long id, Requests.EquipmentRequest request) {
        Equipment existing = equipmentMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("器械不存在");
        }
        Equipment equipment = buildEquipment(request, existing);
        equipment.setId(id);
        equipment.setEquipmentNo(existing.getEquipmentNo());
        equipmentMapper.update(equipment);
        return equipmentMapper.findEquipmentVO(id);
    }

    @Override
    @Transactional
    public EquipmentVO updateEquipmentStatus(Long id, String status) {
        Equipment existing = equipmentMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("器械不存在");
        }
        String target = Rules.requireIn(status, Rules.EQUIPMENT_STATUSES, "器械状态");
        equipmentMapper.updateStatus(id, target);
        return equipmentMapper.findEquipmentVO(id);
    }

    @Override
    @Transactional
    public void deleteEquipment(Long id) {
        Equipment existing = equipmentMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("器械不存在");
        }
        if (equipmentMapper.countUsage(id) > 0) {
            throw BusinessException.conflict("该器械已有使用记录，无法删除");
        }
        equipmentMapper.deleteById(id);
    }

    private Equipment buildEquipment(Requests.EquipmentRequest req, Equipment existing) {
        if (req == null) {
            throw BusinessException.badRequest("请求参数不能为空");
        }
        String name = Params.requireText(req.name(), "器械名称");
        if (name.length() > 100) {
            throw BusinessException.badRequest("器械名称不能超过 100 个字符");
        }
        String category = Rules.requireIn(req.category(), Rules.EQUIPMENT_CATEGORIES, "器械分类");
        Long venueId = req.venueId();
        if (venueId == null) {
            throw BusinessException.badRequest("请选择所属场地");
        }
        if (venueMapper.findById(venueId) == null) {
            throw BusinessException.badRequest("所属场地不存在");
        }
        String brand = Params.optionalText(req.brand());
        if (brand != null && brand.length() > 100) {
            throw BusinessException.badRequest("品牌不能超过 100 个字符");
        }
        Integer quantity = req.quantity() == null ? 1 : req.quantity();
        if (quantity < 1 || quantity > 999) {
            throw BusinessException.badRequest("数量需在 1-999 之间");
        }
        String fallbackStatus = existing == null ? "NORMAL" : existing.getStatus();
        String status = Rules.optionalIn(req.status(), Rules.EQUIPMENT_STATUSES, "器械状态", fallbackStatus);
        LocalDate purchaseDate = Params.date(req.purchaseDate(), "采购日期");
        LocalDate lastMaintenanceDate = Params.date(req.lastMaintenanceDate(), "上次维护日期");
        LocalDate nextMaintenanceDate = Params.date(req.nextMaintenanceDate(), "下次维护日期");
        String remark = Params.optionalText(req.remark());
        if (remark != null && remark.length() > 500) {
            throw BusinessException.badRequest("备注不能超过 500 个字符");
        }
        if (existing != null) {
            if (req.purchaseDate() == null) {
                purchaseDate = existing.getPurchaseDate();
            }
            if (req.lastMaintenanceDate() == null) {
                lastMaintenanceDate = existing.getLastMaintenanceDate();
            }
            if (req.nextMaintenanceDate() == null) {
                nextMaintenanceDate = existing.getNextMaintenanceDate();
            }
        }
        Equipment equipment = new Equipment();
        equipment.setName(name);
        equipment.setCategory(category);
        equipment.setVenueId(venueId);
        equipment.setBrand(brand);
        equipment.setQuantity(quantity);
        equipment.setStatus(status);
        equipment.setPurchaseDate(purchaseDate);
        equipment.setLastMaintenanceDate(lastMaintenanceDate);
        equipment.setNextMaintenanceDate(nextMaintenanceDate);
        equipment.setRemark(remark);
        return equipment;
    }
}
