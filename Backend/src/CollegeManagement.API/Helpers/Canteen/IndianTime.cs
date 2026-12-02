using System;

namespace CollegeManagement.API.Helpers.Canteen
{
    /// <summary>
    /// Utility for Indian Standard Time (IST, UTC+05:30).
    /// </summary>
    public static class IndianTime
    {
        public static readonly TimeZoneInfo Zone = ResolveIndianTimeZone();

        private static TimeZoneInfo ResolveIndianTimeZone()
        {
            try
            {
                if (TimeZoneInfo.TryFindSystemTimeZoneById("India Standard Time", out var tzWin))
                    return tzWin;
            }
            catch { }

            try
            {
                if (TimeZoneInfo.TryFindSystemTimeZoneById("Asia/Kolkata", out var tzIana))
                    return tzIana;
            }
            catch { }

            try
            {
                if (TimeZoneInfo.TryFindSystemTimeZoneById("Asia/Calcutta", out var tzAlt))
                    return tzAlt;
            }
            catch { }

            return TimeZoneInfo.CreateCustomTimeZone("IST", TimeSpan.FromMinutes(330), "India Standard Time", "India Standard Time");
        }

        public static DateTime Now => TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Zone);

        public static DateTime Today => Now.Date;

        public static DateTime ToIst(DateTime utcDateTime)
        {
            var utc = DateTime.SpecifyKind(utcDateTime, DateTimeKind.Utc);
            return TimeZoneInfo.ConvertTimeFromUtc(utc, Zone);
        }

        public static DateTime ToUtc(DateTime istDateTime)
        {
            return TimeZoneInfo.ConvertTimeToUtc(istDateTime, Zone);
        }
    }
}
