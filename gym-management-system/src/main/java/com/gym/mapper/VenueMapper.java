package com.gym.mapper;

import com.gym.pojo.Venue;
import com.gym.vo.MemberVenueVO;
import com.gym.vo.VenueVO;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.util.Map;

public interface VenueMapper {

    List<VenueVO> findVenues(Map<String, Object> q);

    long countVenues(Map<String, Object> q);

    VenueVO findVenueVO(@Param("id") Long id);

    Venue findById(@Param("id") Long id);

    List<Map<String, Object>> findOptions();

    List<MemberVenueVO> findActiveVenues();

    int insert(Venue venue);

    int update(Venue venue);

    int deleteById(@Param("id") Long id);

    long countClassesByVenue(@Param("id") Long id);

    long countEquipmentByVenue(@Param("id") Long id);

    long countFutureNonCancelledByVenue(@Param("id") Long id);
}
