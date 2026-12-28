package com.gym.mapper;

import com.gym.pojo.Venue;
import com.gym.vo.MemberVenueVO;
import com.gym.vo.VenueVO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

public interface VenueMapper {

    List<VenueVO> findVenues(Map<String, Object> q);

    long countVenues(Map<String, Object> q);

    VenueVO findVenueVO(@Param("id") Long id);

    @Select("SELECT * FROM venue WHERE id = #{id}")
    Venue findById(@Param("id") Long id);

    List<Map<String, Object>> findOptions();

    List<MemberVenueVO> findActiveVenues();

    int insert(Venue venue);

    int update(Venue venue);

    @Delete("DELETE FROM venue WHERE id = #{id}")
    int deleteById(@Param("id") Long id);

    @Select("SELECT COUNT(*) FROM fitness_class WHERE venue_id = #{id}")
    long countClassesByVenue(@Param("id") Long id);

    @Select("SELECT COUNT(*) FROM equipment WHERE venue_id = #{id}")
    long countEquipmentByVenue(@Param("id") Long id);

    @Select("SELECT COUNT(*) FROM fitness_class WHERE venue_id = #{id} AND status <> 'CANCELLED' AND start_time > NOW()")
    long countFutureNonCancelledByVenue(@Param("id") Long id);
}
