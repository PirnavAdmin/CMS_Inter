using CollegeManagement.API.Models.Tenancy;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Data
{
    public class MasterDbContext : DbContext
    {
        public MasterDbContext(DbContextOptions<MasterDbContext> options)
            : base(options)
        {
        }

        public DbSet<TenantRecord> Tenants => Set<TenantRecord>();
        public DbSet<UserTenantDirectoryEntry> UserTenantDirectory => Set<UserTenantDirectoryEntry>();
        public DbSet<TenantMigrationHistoryEntry> TenantMigrationHistory => Set<TenantMigrationHistoryEntry>();

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.Entity<TenantRecord>(entity =>
            {
                entity.HasIndex(e => e.CollegeCode).IsUnique();
                entity.HasIndex(e => e.DatabaseName).IsUnique();
            });

            modelBuilder.Entity<UserTenantDirectoryEntry>(entity =>
            {
                entity.HasIndex(e => e.NormalizedIdentifier);
                entity.HasIndex(e => new { e.NormalizedIdentifier, e.CollegeId, e.IdentifierType }).IsUnique();
                entity.HasIndex(e => new { e.CollegeId, e.UserId });
            });

            modelBuilder.Entity<TenantMigrationHistoryEntry>(entity =>
            {
                entity.HasIndex(e => new { e.CollegeId, e.MigrationKey });
            });
        }
    }
}
