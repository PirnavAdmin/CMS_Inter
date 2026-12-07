using CollegeManagement.API.Services.Interfaces;
using Microsoft.Extensions.Caching.Memory;
using System;
using System.Collections.Concurrent;
using System.Linq;
using System.Threading.Tasks;

namespace CollegeManagement.API.Services.Implementations
{
    public class LookupCacheService : ILookupCacheService
    {
        private readonly IMemoryCache _memoryCache;
        private readonly ITenantContext? _tenantContext;
        private static readonly ConcurrentDictionary<string, byte> _trackedKeys = new ConcurrentDictionary<string, byte>();

        public LookupCacheService(IMemoryCache memoryCache, ITenantContext? tenantContext = null)
        {
            _memoryCache = memoryCache;
            _tenantContext = tenantContext;
        }

        private string ScopeKey(string key) => $"t:{_tenantContext?.CollegeId ?? 0}:{key}";

        public async Task<T> GetOrCreateAsync<T>(string key, Func<Task<T>> factory, TimeSpan? expiration = null)
        {
            var scopedKey = ScopeKey(key);
            if (_memoryCache.TryGetValue(scopedKey, out T? cachedValue) && cachedValue != null)
            {
                return cachedValue;
            }

            var value = await factory();
            if (value != null)
            {
                _memoryCache.Set(scopedKey, value, expiration ?? TimeSpan.FromMinutes(30));
                _trackedKeys.TryAdd(scopedKey, 0);
            }
            return value;
        }

        public void Remove(string key)
        {
            var scopedKey = ScopeKey(key);
            _memoryCache.Remove(scopedKey);
            _trackedKeys.TryRemove(scopedKey, out _);
        }

        public void RemoveByPrefix(string prefix)
        {
            var scopedPrefix = ScopeKey(prefix);
            var keysToRemove = _trackedKeys.Keys
                .Where(k => k.StartsWith(scopedPrefix, StringComparison.OrdinalIgnoreCase))
                .ToList();

            foreach (var key in keysToRemove)
            {
                _memoryCache.Remove(key);
                _trackedKeys.TryRemove(key, out _);
            }
        }
    }
}
