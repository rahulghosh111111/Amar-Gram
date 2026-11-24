// =============================================================
//  CactusMart — ASP.NET Core 8 Web API
//  Single-file reference implementation.
//  In production: split into separate files per namespace.
// =============================================================

// ───────────────────────────────────────────────────────────
//  FILE: Program.cs
// ───────────────────────────────────────────────────────────
using CactusMart.API.Data;
using CactusMart.API.Repositories;
using CactusMart.API.Services;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// ── Database ─────────────────────────────────────────────────
builder.Services.AddDbContext<AppDbContext>(opts =>
    opts.UseNpgsql(builder.Configuration.GetConnectionString("Default")));

// ── Repositories ─────────────────────────────────────────────
builder.Services.AddScoped<ICactusRepository,    CactusRepository>();
builder.Services.AddScoped<ICategoryRepository,  CategoryRepository>();
builder.Services.AddScoped<IAuctionRepository,   AuctionRepository>();
builder.Services.AddScoped<IBidRepository,       BidRepository>();

// ── Services ─────────────────────────────────────────────────
builder.Services.AddScoped<ICactusService,   CactusService>();
builder.Services.AddScoped<ICategoryService, CategoryService>();
builder.Services.AddScoped<IAuctionService,  AuctionService>();

// ── CORS ─────────────────────────────────────────────────────
builder.Services.AddCors(opts =>
    opts.AddDefaultPolicy(p => p.WithOrigins("http://localhost:3000")
                                 .AllowAnyHeader()
                                 .AllowAnyMethod()));

var app = builder.Build();

if (app.Environment.IsDevelopment()) { app.UseSwagger(); app.UseSwaggerUI(); }

app.UseHttpsRedirection();
app.UseCors();
app.UseAuthorization();
app.MapControllers();
app.Run();


// ═══════════════════════════════════════════════════════════
//  FILE: appsettings.json  (excerpt)
// ═══════════════════════════════════════════════════════════
/*
{
  "ConnectionStrings": {
    "Default": "Host=localhost;Port=5432;Database=cactusmart;Username=postgres;Password=your_password"
  },
  "Logging": {
    "LogLevel": { "Default": "Information" }
  }
}
*/


// ═══════════════════════════════════════════════════════════
//  NAMESPACE: CactusMart.API.Models  (EF Core Entities)
// ═══════════════════════════════════════════════════════════

namespace CactusMart.API.Models
{
    public enum MediaType { Image, Video }

    public class Category
    {
        public int    Id          { get; set; }
        public string Name        { get; set; } = default!;
        public string? Description { get; set; }
        public DateTime CreatedAt { get; set; }
        public ICollection<Cactus> Cacti { get; set; } = [];
    }

    public class Cactus
    {
        public int      Id          { get; set; }
        public string   Name        { get; set; } = default!;
        public string?  Description { get; set; }
        public int      CategoryId  { get; set; }
        public decimal  BasePrice   { get; set; }
        public DateTime CreatedAt   { get; set; }
        public DateTime UpdatedAt   { get; set; }

        public Category              Category { get; set; } = default!;
        public ICollection<Media>    Media    { get; set; } = [];
        public Auction?              Auction  { get; set; }
    }

    public class Media
    {
        public int       Id        { get; set; }
        public int       CactusId  { get; set; }
        public MediaType Type      { get; set; }
        public string    Url       { get; set; } = default!;
        public short     SortOrder { get; set; }
        public DateTime  CreatedAt { get; set; }
        public Cactus    Cactus    { get; set; } = default!;
    }

    public class User
    {
        public Guid     Id        { get; set; }
        public string   Username  { get; set; } = default!;
        public string   Email     { get; set; } = default!;
        public DateTime CreatedAt { get; set; }
        public ICollection<Bid> Bids { get; set; } = [];
    }

    public class Auction
    {
        public int      Id            { get; set; }
        public int      CactusId      { get; set; }
        public decimal  StartPrice    { get; set; }
        public decimal  CurrentPrice  { get; set; }
        public decimal  BidIncrement  { get; set; }
        public DateTime EndsAt        { get; set; }
        public bool     IsActive      { get; set; }
        public DateTime CreatedAt     { get; set; }
        public DateTime UpdatedAt     { get; set; }

        public Cactus         Cactus { get; set; } = default!;
        public ICollection<Bid> Bids { get; set; } = [];
    }

    public class Bid
    {
        public int      Id        { get; set; }
        public int      AuctionId { get; set; }
        public Guid     UserId    { get; set; }
        public decimal  Amount    { get; set; }
        public DateTime PlacedAt  { get; set; }

        public Auction Auction { get; set; } = default!;
        public User    User    { get; set; } = default!;
    }
}


// ═══════════════════════════════════════════════════════════
//  NAMESPACE: CactusMart.API.Data  (DbContext)
// ═══════════════════════════════════════════════════════════

namespace CactusMart.API.Data
{
    using CactusMart.API.Models;
    using Microsoft.EntityFrameworkCore;

    public class AppDbContext(DbContextOptions<AppDbContext> opts) : DbContext(opts)
    {
        public DbSet<Category> Categories { get; set; }
        public DbSet<Cactus>   Cacti      { get; set; }
        public DbSet<Media>    Media      { get; set; }
        public DbSet<User>     Users      { get; set; }
        public DbSet<Auction>  Auctions   { get; set; }
        public DbSet<Bid>      Bids       { get; set; }

        protected override void OnModelCreating(ModelBuilder mb)
        {
            mb.Entity<Cactus>()
              .HasOne(c => c.Category)
              .WithMany(cat => cat.Cacti)
              .HasForeignKey(c => c.CategoryId)
              .OnDelete(DeleteBehavior.Restrict);

            mb.Entity<Cactus>()
              .HasOne(c => c.Auction)
              .WithOne(a => a.Cactus)
              .HasForeignKey<Auction>(a => a.CactusId)
              .OnDelete(DeleteBehavior.Cascade);

            mb.Entity<Media>()
              .HasOne(m => m.Cactus)
              .WithMany(c => c.Media)
              .HasForeignKey(m => m.CactusId)
              .OnDelete(DeleteBehavior.Cascade);

            mb.Entity<Bid>()
              .HasOne(b => b.Auction)
              .WithMany(a => a.Bids)
              .HasForeignKey(b => b.AuctionId)
              .OnDelete(DeleteBehavior.Cascade);

            mb.Entity<Bid>()
              .HasOne(b => b.User)
              .WithMany(u => u.Bids)
              .HasForeignKey(b => b.UserId)
              .OnDelete(DeleteBehavior.Cascade);

            // Decimal precision
            mb.Entity<Cactus>().Property(c => c.BasePrice).HasPrecision(10, 2);
            mb.Entity<Auction>().Property(a => a.StartPrice).HasPrecision(10, 2);
            mb.Entity<Auction>().Property(a => a.CurrentPrice).HasPrecision(10, 2);
            mb.Entity<Auction>().Property(a => a.BidIncrement).HasPrecision(10, 2);
            mb.Entity<Bid>().Property(b => b.Amount).HasPrecision(10, 2);

            // Enum stored as string
            mb.Entity<Media>().Property(m => m.Type).HasConversion<string>();
        }
    }
}


// ═══════════════════════════════════════════════════════════
//  NAMESPACE: CactusMart.API.DTOs
// ═══════════════════════════════════════════════════════════

namespace CactusMart.API.DTOs
{
    // ── Category ──────────────────────────────────────────
    public record CategoryDto(int Id, string Name, string? Description);

    // ── Cactus ────────────────────────────────────────────
    public record MediaDto(int Id, string Type, string Url, short SortOrder);

    public record CactusListDto(
        int     Id,
        string  Name,
        string? Description,
        string  CategoryName,
        decimal BasePrice,
        bool    HasAuction,
        string? ThumbnailUrl);

    public record CactusDetailDto(
        int          Id,
        string       Name,
        string?      Description,
        int          CategoryId,
        string       CategoryName,
        decimal      BasePrice,
        DateTime     CreatedAt,
        List<MediaDto> Media,
        AuctionDto?  Auction);

    public record CreateCactusDto(
        string  Name,
        string? Description,
        int     CategoryId,
        decimal BasePrice);

    public record UpdateCactusDto(
        string  Name,
        string? Description,
        int     CategoryId,
        decimal BasePrice);

    // ── Auction ───────────────────────────────────────────
    public record AuctionDto(
        int      Id,
        int      CactusId,
        decimal  StartPrice,
        decimal  CurrentPrice,
        decimal  BidIncrement,
        DateTime EndsAt,
        bool     IsActive,
        int      TotalBids);

    // ── Bid ───────────────────────────────────────────────
    public record PlaceBidDto(int CactusId, Guid UserId, decimal Amount);

    public record BidHistoryDto(
        int      Id,
        string   Username,
        decimal  Amount,
        DateTime PlacedAt);

    // ── Pagination ────────────────────────────────────────
    public record PagedResult<T>(
        List<T> Items,
        int     TotalCount,
        int     Page,
        int     PageSize)
    {
        public int TotalPages => (int)Math.Ceiling((double)TotalCount / PageSize);
    }

    // ── Error ─────────────────────────────────────────────
    public record ApiError(string Code, string Message);
}


// ═══════════════════════════════════════════════════════════
//  NAMESPACE: CactusMart.API.Repositories
// ═══════════════════════════════════════════════════════════

namespace CactusMart.API.Repositories
{
    using CactusMart.API.Data;
    using CactusMart.API.Models;
    using Microsoft.EntityFrameworkCore;

    // ── Interfaces ────────────────────────────────────────
    public interface ICactusRepository
    {
        Task<(List<Cactus> Items, int Total)> GetPagedAsync(int page, int pageSize, int? categoryId, CancellationToken ct);
        Task<Cactus?> GetByIdAsync(int id, CancellationToken ct);
        Task<Cactus>  AddAsync(Cactus entity, CancellationToken ct);
        Task UpdateAsync(Cactus entity, CancellationToken ct);
        Task DeleteAsync(Cactus entity, CancellationToken ct);
    }

    public interface ICategoryRepository
    {
        Task<List<Category>> GetAllAsync(CancellationToken ct);
        Task<Category?> GetByIdAsync(int id, CancellationToken ct);
    }

    public interface IAuctionRepository
    {
        Task<Auction?> GetByCactusIdAsync(int cactusId, CancellationToken ct);
        Task<Auction?> GetByIdAsync(int id, CancellationToken ct);
        Task UpdateAsync(Auction entity, CancellationToken ct);
    }

    public interface IBidRepository
    {
        Task<List<Bid>> GetByAuctionIdAsync(int auctionId, CancellationToken ct);
        Task<Bid> AddAsync(Bid entity, CancellationToken ct);
    }

    // ── Implementations ───────────────────────────────────
    public class CactusRepository(AppDbContext db) : ICactusRepository
    {
        public async Task<(List<Cactus> Items, int Total)> GetPagedAsync(
            int page, int pageSize, int? categoryId, CancellationToken ct)
        {
            var q = db.Cacti
                      .Include(c => c.Category)
                      .Include(c => c.Media.OrderBy(m => m.SortOrder))
                      .Include(c => c.Auction)
                      .AsQueryable();

            if (categoryId.HasValue) q = q.Where(c => c.CategoryId == categoryId.Value);

            var total = await q.CountAsync(ct);
            var items = await q.OrderBy(c => c.Name)
                               .Skip((page - 1) * pageSize)
                               .Take(pageSize)
                               .ToListAsync(ct);
            return (items, total);
        }

        public Task<Cactus?> GetByIdAsync(int id, CancellationToken ct) =>
            db.Cacti
              .Include(c => c.Category)
              .Include(c => c.Media.OrderBy(m => m.SortOrder))
              .Include(c => c.Auction)
              .FirstOrDefaultAsync(c => c.Id == id, ct);

        public async Task<Cactus> AddAsync(Cactus entity, CancellationToken ct)
        {
            db.Cacti.Add(entity);
            await db.SaveChangesAsync(ct);
            return entity;
        }

        public async Task UpdateAsync(Cactus entity, CancellationToken ct)
        {
            db.Cacti.Update(entity);
            await db.SaveChangesAsync(ct);
        }

        public async Task DeleteAsync(Cactus entity, CancellationToken ct)
        {
            db.Cacti.Remove(entity);
            await db.SaveChangesAsync(ct);
        }
    }

    public class CategoryRepository(AppDbContext db) : ICategoryRepository
    {
        public Task<List<Category>> GetAllAsync(CancellationToken ct) =>
            db.Categories.OrderBy(c => c.Name).ToListAsync(ct);

        public Task<Category?> GetByIdAsync(int id, CancellationToken ct) =>
            db.Categories.FirstOrDefaultAsync(c => c.Id == id, ct);
    }

    public class AuctionRepository(AppDbContext db) : IAuctionRepository
    {
        public Task<Auction?> GetByCactusIdAsync(int cactusId, CancellationToken ct) =>
            db.Auctions.Include(a => a.Bids).ThenInclude(b => b.User)
              .FirstOrDefaultAsync(a => a.CactusId == cactusId, ct);

        public Task<Auction?> GetByIdAsync(int id, CancellationToken ct) =>
            db.Auctions.Include(a => a.Bids).ThenInclude(b => b.User)
              .FirstOrDefaultAsync(a => a.Id == id, ct);

        public async Task UpdateAsync(Auction entity, CancellationToken ct)
        {
            db.Auctions.Update(entity);
            await db.SaveChangesAsync(ct);
        }
    }

    public class BidRepository(AppDbContext db) : IBidRepository
    {
        public Task<List<Bid>> GetByAuctionIdAsync(int auctionId, CancellationToken ct) =>
            db.Bids.Include(b => b.User)
              .Where(b => b.AuctionId == auctionId)
              .OrderByDescending(b => b.PlacedAt)
              .ToListAsync(ct);

        public async Task<Bid> AddAsync(Bid entity, CancellationToken ct)
        {
            db.Bids.Add(entity);
            await db.SaveChangesAsync(ct);
            return entity;
        }
    }
}


// ═══════════════════════════════════════════════════════════
//  NAMESPACE: CactusMart.API.Services
// ═══════════════════════════════════════════════════════════

namespace CactusMart.API.Services
{
    using CactusMart.API.DTOs;
    using CactusMart.API.Models;
    using CactusMart.API.Repositories;

    // ── Interfaces ────────────────────────────────────────
    public interface ICactusService
    {
        Task<PagedResult<CactusListDto>> GetPagedAsync(int page, int pageSize, int? categoryId, CancellationToken ct);
        Task<CactusDetailDto?> GetByIdAsync(int id, CancellationToken ct);
        Task<CactusDetailDto>  CreateAsync(CreateCactusDto dto, CancellationToken ct);
        Task<CactusDetailDto?> UpdateAsync(int id, UpdateCactusDto dto, CancellationToken ct);
        Task<bool>             DeleteAsync(int id, CancellationToken ct);
    }

    public interface ICategoryService
    {
        Task<List<CategoryDto>> GetAllAsync(CancellationToken ct);
    }

    public interface IAuctionService
    {
        Task<AuctionDto?>         GetByCactusIdAsync(int cactusId, CancellationToken ct);
        Task<(bool Ok, string? Error, BidHistoryDto? Bid)> PlaceBidAsync(PlaceBidDto dto, CancellationToken ct);
        Task<List<BidHistoryDto>> GetHistoryAsync(int cactusId, CancellationToken ct);
    }

    // ── Implementations ───────────────────────────────────
    public class CactusService(ICactusRepository repo) : ICactusService
    {
        public async Task<PagedResult<CactusListDto>> GetPagedAsync(
            int page, int pageSize, int? categoryId, CancellationToken ct)
        {
            var (items, total) = await repo.GetPagedAsync(page, pageSize, categoryId, ct);
            var dtos = items.Select(ToListDto).ToList();
            return new PagedResult<CactusListDto>(dtos, total, page, pageSize);
        }

        public async Task<CactusDetailDto?> GetByIdAsync(int id, CancellationToken ct)
        {
            var c = await repo.GetByIdAsync(id, ct);
            return c is null ? null : ToDetailDto(c);
        }

        public async Task<CactusDetailDto> CreateAsync(CreateCactusDto dto, CancellationToken ct)
        {
            var entity = new Cactus
            {
                Name        = dto.Name,
                Description = dto.Description,
                CategoryId  = dto.CategoryId,
                BasePrice   = dto.BasePrice,
                CreatedAt   = DateTime.UtcNow,
                UpdatedAt   = DateTime.UtcNow,
            };
            var saved = await repo.AddAsync(entity, ct);
            var full  = await repo.GetByIdAsync(saved.Id, ct);
            return ToDetailDto(full!);
        }

        public async Task<CactusDetailDto?> UpdateAsync(int id, UpdateCactusDto dto, CancellationToken ct)
        {
            var entity = await repo.GetByIdAsync(id, ct);
            if (entity is null) return null;
            entity.Name        = dto.Name;
            entity.Description = dto.Description;
            entity.CategoryId  = dto.CategoryId;
            entity.BasePrice   = dto.BasePrice;
            entity.UpdatedAt   = DateTime.UtcNow;
            await repo.UpdateAsync(entity, ct);
            return ToDetailDto(entity);
        }

        public async Task<bool> DeleteAsync(int id, CancellationToken ct)
        {
            var entity = await repo.GetByIdAsync(id, ct);
            if (entity is null) return false;
            await repo.DeleteAsync(entity, ct);
            return true;
        }

        private static CactusListDto ToListDto(Cactus c) => new(
            c.Id, c.Name, c.Description,
            c.Category.Name, c.BasePrice,
            c.Auction is not null,
            c.Media.FirstOrDefault(m => m.Type == MediaType.Image)?.Url);

        private static CactusDetailDto ToDetailDto(Cactus c) => new(
            c.Id, c.Name, c.Description,
            c.CategoryId, c.Category.Name, c.BasePrice, c.CreatedAt,
            c.Media.Select(m => new MediaDto(m.Id, m.Type.ToString(), m.Url, m.SortOrder)).ToList(),
            c.Auction is null ? null : new AuctionDto(
                c.Auction.Id, c.Auction.CactusId,
                c.Auction.StartPrice, c.Auction.CurrentPrice,
                c.Auction.BidIncrement, c.Auction.EndsAt,
                c.Auction.IsActive, c.Auction.Bids.Count));
    }

    public class CategoryService(ICategoryRepository repo) : ICategoryService
    {
        public async Task<List<CategoryDto>> GetAllAsync(CancellationToken ct)
        {
            var cats = await repo.GetAllAsync(ct);
            return cats.Select(c => new CategoryDto(c.Id, c.Name, c.Description)).ToList();
        }
    }

    public class AuctionService(
        IAuctionRepository auctionRepo,
        IBidRepository     bidRepo) : IAuctionService
    {
        public async Task<AuctionDto?> GetByCactusIdAsync(int cactusId, CancellationToken ct)
        {
            var a = await auctionRepo.GetByCactusIdAsync(cactusId, ct);
            return a is null ? null : ToDto(a);
        }

        public async Task<(bool Ok, string? Error, BidHistoryDto? Bid)> PlaceBidAsync(
            PlaceBidDto dto, CancellationToken ct)
        {
            var auction = await auctionRepo.GetByCactusIdAsync(dto.CactusId, ct);
            if (auction is null)
                return (false, "Auction not found for this cactus.", null);
            if (!auction.IsActive || auction.EndsAt <= DateTime.UtcNow)
                return (false, "This auction has ended.", null);
            if (dto.Amount <= auction.CurrentPrice)
                return (false, $"Bid must exceed current price of ${auction.CurrentPrice:F2}.", null);

            var bid = new Bid
            {
                AuctionId = auction.Id,
                UserId    = dto.UserId,
                Amount    = dto.Amount,
                PlacedAt  = DateTime.UtcNow,
            };
            auction.CurrentPrice = dto.Amount;
            auction.UpdatedAt    = DateTime.UtcNow;

            var savedBid = await bidRepo.AddAsync(bid, ct);
            await auctionRepo.UpdateAsync(auction, ct);

            // Reload user for response
            var history = await bidRepo.GetByAuctionIdAsync(auction.Id, ct);
            var latest  = history.First(b => b.Id == savedBid.Id);
            return (true, null, ToBidDto(latest));
        }

        public async Task<List<BidHistoryDto>> GetHistoryAsync(int cactusId, CancellationToken ct)
        {
            var auction = await auctionRepo.GetByCactusIdAsync(cactusId, ct);
            if (auction is null) return [];
            var bids = await bidRepo.GetByAuctionIdAsync(auction.Id, ct);
            return bids.Select(ToBidDto).ToList();
        }

        private static AuctionDto ToDto(Auction a) => new(
            a.Id, a.CactusId, a.StartPrice, a.CurrentPrice,
            a.BidIncrement, a.EndsAt, a.IsActive, a.Bids.Count);

        private static BidHistoryDto ToBidDto(Bid b) =>
            new(b.Id, b.User.Username, b.Amount, b.PlacedAt);
    }
}


// ═══════════════════════════════════════════════════════════
//  NAMESPACE: CactusMart.API.Controllers
// ═══════════════════════════════════════════════════════════

namespace CactusMart.API.Controllers
{
    using CactusMart.API.DTOs;
    using CactusMart.API.Services;
    using Microsoft.AspNetCore.Mvc;

    // ── /categories ───────────────────────────────────────
    [ApiController, Route("categories")]
    public class CategoriesController(ICategoryService svc) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> GetAll(CancellationToken ct)
        {
            var list = await svc.GetAllAsync(ct);
            return Ok(list);
        }
    }

    // ── /cactus ───────────────────────────────────────────
    [ApiController, Route("cactus")]
    public class CactusController(ICactusService svc) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> GetAll(
            [FromQuery] int  page       = 1,
            [FromQuery] int  pageSize   = 12,
            [FromQuery] int? categoryId = null,
            CancellationToken ct = default)
        {
            if (page < 1 || pageSize is < 1 or > 50)
                return BadRequest(new ApiError("INVALID_PARAMS", "page ≥ 1, pageSize 1–50."));
            var result = await svc.GetPagedAsync(page, pageSize, categoryId, ct);
            return Ok(result);
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetById(int id, CancellationToken ct)
        {
            var dto = await svc.GetByIdAsync(id, ct);
            return dto is null ? NotFound(new ApiError("NOT_FOUND", $"Cactus {id} not found.")) : Ok(dto);
        }

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] CreateCactusDto dto, CancellationToken ct)
        {
            if (dto.BasePrice < 0)
                return BadRequest(new ApiError("INVALID_PRICE", "BasePrice must be ≥ 0."));
            var created = await svc.CreateAsync(dto, ct);
            return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
        }

        [HttpPut("{id:int}")]
        public async Task<IActionResult> Update(int id, [FromBody] UpdateCactusDto dto, CancellationToken ct)
        {
            var updated = await svc.UpdateAsync(id, dto, ct);
            return updated is null
                ? NotFound(new ApiError("NOT_FOUND", $"Cactus {id} not found."))
                : Ok(updated);
        }

        [HttpDelete("{id:int}")]
        public async Task<IActionResult> Delete(int id, CancellationToken ct)
        {
            var deleted = await svc.DeleteAsync(id, ct);
            return deleted ? NoContent() : NotFound(new ApiError("NOT_FOUND", $"Cactus {id} not found."));
        }
    }

    // ── /auction ──────────────────────────────────────────
    [ApiController, Route("auction")]
    public class AuctionController(IAuctionService svc) : ControllerBase
    {
        [HttpGet("{cactusId:int}")]
        public async Task<IActionResult> GetByCactus(int cactusId, CancellationToken ct)
        {
            var dto = await svc.GetByCactusIdAsync(cactusId, ct);
            return dto is null
                ? NotFound(new ApiError("NOT_FOUND", $"No auction for cactus {cactusId}."))
                : Ok(dto);
        }

        [HttpPost("bid")]
        public async Task<IActionResult> PlaceBid([FromBody] PlaceBidDto dto, CancellationToken ct)
        {
            if (dto.Amount <= 0)
                return BadRequest(new ApiError("INVALID_AMOUNT", "Bid amount must be positive."));
            var (ok, error, bid) = await svc.PlaceBidAsync(dto, ct);
            return ok
                ? Ok(bid)
                : BadRequest(new ApiError("BID_REJECTED", error!));
        }

        [HttpGet("history/{cactusId:int}")]
        public async Task<IActionResult> GetHistory(int cactusId, CancellationToken ct)
        {
            var history = await svc.GetHistoryAsync(cactusId, ct);
            return Ok(history);
        }
    }
}
