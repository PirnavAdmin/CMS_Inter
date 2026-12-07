using System;
using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;

namespace CollegeManagement.API.Services.Implementations
{
    public class AttendanceCacheService : IAttendanceCacheService
    {
        private readonly IMemoryCache _memoryCache;
        private readonly IHttpContextAccessor? _httpContextAccessor;
        private static readonly ConcurrentDictionary<string, byte> _keys = new ConcurrentDictionary<string, byte>();

        public AttendanceCacheService(IMemoryCache memoryCache, IHttpContextAccessor? httpContextAccessor = null)
        {
            _memoryCache = memoryCache;
            _httpContextAccessor = httpContextAccessor;
        }

        private int ResolveCollegeId()
        {
            var tenantContext = _httpContextAccessor?.HttpContext?.RequestServices.GetService<ITenantContext>();
            return tenantContext?.CollegeId ?? 0;
        }

        public string GetCacheKey<T>(string endpointName, T request)
        {
            var collegeId = ResolveCollegeId();
            if (request == null)
            {
                return $"attendance:t:{collegeId}:{endpointName}";
            }

            var json = JsonSerializer.Serialize(request);
            using (var sha256 = SHA256.Create())
            {
                var hashBytes = sha256.ComputeHash(Encoding.UTF8.GetBytes(json));
                var sb = new StringBuilder();
                foreach (var b in hashBytes)
                {
                    sb.Append(b.ToString("x2"));
                }
                return $"attendance:t:{collegeId}:{endpointName}:{sb.ToString()}";
            }
        }

        public async Task<T> GetOrCreateAsync<T>(string key, Func<Task<T>> factory)
        {
            if (_memoryCache.TryGetValue(key, out T? cachedValue) && cachedValue != null)
            {
                return cachedValue;
            }

            var value = await factory();
            if (value != null)
            {
                var cacheEntryOptions = new MemoryCacheEntryOptions()
                    .SetAbsoluteExpiration(TimeSpan.FromMinutes(5))
                    .RegisterPostEvictionCallback((k, _, _, _) =>
                    {
                        if (k is string keyString)
                        {
                            _keys.TryRemove(keyString, out _);
                        }
                    });

                _memoryCache.Set(key, value, cacheEntryOptions);
                _keys.TryAdd(key, 0);
            }
            return value;
        }

        public void InvalidateAll()
        {
            foreach (var key in _keys.Keys)
            {
                _memoryCache.Remove(key);
            }
            _keys.Clear();
        }
    }
}
