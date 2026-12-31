using System.Data;
using CollegeManagement.API.Models.Hostel;
using CollegeManagement.API.Repositories.Interfaces.Hostel;
using Dapper;
using Microsoft.AspNetCore.Http;
using MySqlConnector;

namespace CollegeManagement.API.Repositories.Implementations.Hostel
{
    public class RoomMasterRepository : IRoomMasterRepository
    {
        private readonly IDbConnection _dbConnection;
        private readonly IHttpContextAccessor? _httpContextAccessor;

        public RoomMasterRepository(IDbConnection dbConnection, IHttpContextAccessor? httpContextAccessor = null)
        {
            _dbConnection = dbConnection;
            _httpContextAccessor = httpContextAccessor;
        }

        private int? ResolveCollegeId()
        {
            var claim = _httpContextAccessor?.HttpContext?.User?.FindFirst("CollegeId")?.Value
                     ?? _httpContextAccessor?.HttpContext?.User?.FindFirst("collegeId")?.Value;
            if (int.TryParse(claim, out int cid) && cid > 0) return cid;
            return null;
        }

        public async Task<IEnumerable<RoomMaster>> GetAllAsync(
            int? hostelId = null,
            int? roomTypeId = null,
            string? status = null,
            string? search = null,
            int? campusId = null)
        {
            var collegeId = ResolveCollegeId();
            return await _dbConnection.QueryAsync<RoomMaster>(
                "sp_GetRoomMasters",
                new
                {
                    p_HostelId = hostelId,
                    p_RoomTypeId = roomTypeId,
                    p_Status = status,
                    p_Search = search,
                    p_CampusId = campusId,
                    p_CollegeId = collegeId
                },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<RoomMaster?> GetByIdAsync(int roomId)
        {
            return await _dbConnection.QueryFirstOrDefaultAsync<RoomMaster>(
                "sp_GetRoomMasterById",
                new
                {
                    p_RoomId = roomId,
                    p_CollegeId = ResolveCollegeId()
                },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<RoomMaster?> GetByRoomNumberAsync(
            int hostelId,
            string roomNumber)
        {
            return await _dbConnection.QueryFirstOrDefaultAsync<RoomMaster>(
                "sp_GetRoomMasterByNumber",
                new
                {
                    p_HostelId = hostelId,
                    p_RoomNumber = roomNumber,
                    p_CollegeId = ResolveCollegeId()
                },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<int> CreateAsync(RoomMaster room)
        {
            return await _dbConnection.ExecuteScalarAsync<int>(
                "sp_CreateRoomMaster",
                new
                {
                    p_HostelId = room.HostelId,
                    p_RoomTypeId = room.RoomTypeId,
                    p_FloorLevel = room.FloorLevel,
                    p_RoomNumber = room.RoomNumber,
                    p_Status = room.Status
                },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<bool> UpdateAsync(RoomMaster room)
        {
            var affectedRows = await _dbConnection.ExecuteScalarAsync<int>(
                "sp_UpdateRoomMaster",
                new
                {
                    p_RoomId = room.RoomId,
                    p_HostelId = room.HostelId,
                    p_RoomTypeId = room.RoomTypeId,
                    p_FloorLevel = room.FloorLevel,
                    p_RoomNumber = room.RoomNumber,
                    p_Status = room.Status,
                    p_CollegeId = ResolveCollegeId()
                },
                commandType: CommandType.StoredProcedure);

            return affectedRows > 0;
        }

        public async Task<bool> DeleteAsync(int roomId)
        {
            var affectedRows = await _dbConnection.ExecuteScalarAsync<int>(
                "sp_DeleteRoomMaster",
                new
                {
                    p_RoomId = roomId,
                    p_CollegeId = ResolveCollegeId()
                },
                commandType: CommandType.StoredProcedure);

            return affectedRows > 0;
        }

        public async Task<(bool Deleted, string? BlockingReason)> DeleteWithChecksAsync(int roomId)
        {
            var collegeId = ResolveCollegeId();
            if (_dbConnection.State != ConnectionState.Open)
                _dbConnection.Open();

            using var tx = _dbConnection.BeginTransaction();
            try
            {
                var scopedRoomId = await _dbConnection.ExecuteScalarAsync<int?>(
                    @"SELECT rm.RoomId
                      FROM room_masters rm
                      INNER JOIN hostel_blocks hb ON rm.HostelId = hb.HostelId
                      WHERE rm.RoomId = @RoomId
                        AND (@CollegeId IS NULL OR @CollegeId <= 0 OR hb.CollegeId = @CollegeId)
                      LIMIT 1;",
                    new { RoomId = roomId, CollegeId = collegeId },
                    transaction: tx);

                if (!scopedRoomId.HasValue)
                {
                    tx.Rollback();
                    return (false, "Room not found.");
                }

                var allocationCount = await _dbConnection.ExecuteScalarAsync<int>(
                    @"SELECT COUNT(*)
                      FROM hostel_student_allocations
                      WHERE RoomId = @RoomId
                         OR BedId IN (SELECT BedId FROM hostel_beds WHERE RoomId = @RoomId);",
                    new { RoomId = roomId },
                    transaction: tx);

                if (allocationCount > 0)
                {
                    tx.Rollback();
                    return (false, "Cannot delete room because it has student allocation records. Remove allocations first or mark the room Inactive.");
                }

                var nonAvailableBeds = await _dbConnection.ExecuteScalarAsync<int>(
                    @"SELECT COUNT(*)
                      FROM hostel_beds
                      WHERE RoomId = @RoomId
                        AND COALESCE(BedStatus, 'Available') <> 'Available';",
                    new { RoomId = roomId },
                    transaction: tx);

                if (nonAvailableBeds > 0)
                {
                    tx.Rollback();
                    return (false, "Cannot delete room because one or more beds are occupied or reserved. Free the beds first or mark the room Inactive.");
                }

                var historyCount = await _dbConnection.ExecuteScalarAsync<int>(
                    @"SELECT
                        (SELECT COUNT(*) FROM hostel_attendance WHERE RoomId = @RoomId OR BedId IN (SELECT BedId FROM hostel_beds WHERE RoomId = @RoomId))
                      + (SELECT COUNT(*) FROM hostel_outpass_leave WHERE RoomId = @RoomId)
                      + (SELECT COUNT(*) FROM hostel_transfer_vacate WHERE FromRoomId = @RoomId OR ToRoomId = @RoomId);",
                    new { RoomId = roomId },
                    transaction: tx);

                if (historyCount > 0)
                {
                    tx.Rollback();
                    return (false, "Cannot delete room because it is referenced by hostel attendance, leave, or transfer history. Mark the room Inactive instead.");
                }

                await _dbConnection.ExecuteAsync(
                    @"DELETE FROM hostel_beds
                      WHERE RoomId = @RoomId
                        AND (@CollegeId IS NULL OR @CollegeId <= 0 OR CollegeId = @CollegeId);",
                    new { RoomId = roomId, CollegeId = collegeId },
                    transaction: tx);

                var affectedRows = await _dbConnection.ExecuteScalarAsync<int>(
                    "sp_DeleteRoomMaster",
                    new { p_RoomId = roomId, p_CollegeId = collegeId },
                    transaction: tx,
                    commandType: CommandType.StoredProcedure);

                if (affectedRows <= 0)
                {
                    tx.Rollback();
                    return (false, "Unable to delete room.");
                }

                tx.Commit();
                return (true, null);
            }
            catch (MySqlException ex) when (ex.Number == 1451)
            {
                try { tx.Rollback(); } catch { }
                return (false, "Cannot delete room because it is referenced by existing hostel records. Mark the room Inactive instead.");
            }
            catch
            {
                try { tx.Rollback(); } catch { }
                throw;
            }
        }

        public async Task<bool> ExistsAsync(int roomId)
        {
            var count = await _dbConnection.ExecuteScalarAsync<int>(
                "sp_CheckRoomMasterExists",
                new
                {
                    p_RoomId = roomId,
                    p_CollegeId = ResolveCollegeId()
                },
                commandType: CommandType.StoredProcedure);

            return count > 0;
        }

        public async Task<bool> HostelExistsAsync(int hostelId)
        {
            var count = await _dbConnection.ExecuteScalarAsync<int>(
                "sp_CheckHostelBlockExists",
                new
                {
                    p_HostelId = hostelId,
                    p_CollegeId = ResolveCollegeId()
                },
                commandType: CommandType.StoredProcedure);

            return count > 0;
        }

        public async Task<bool> RoomTypeExistsAsync(int roomTypeId)
        {
            var count = await _dbConnection.ExecuteScalarAsync<int>(
                "sp_CheckRoomTypeConfigExists",
                new
                {
                    p_RoomTypeId = roomTypeId,
                    p_CollegeId = ResolveCollegeId()
                },
                commandType: CommandType.StoredProcedure);

            return count > 0;
        }
    }
}
