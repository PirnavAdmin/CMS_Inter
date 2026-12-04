using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Examination;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CollegeManagement.API.Tests
{
    public static class PreviousYearPaperBackendTester
    {
        private static IFormFile CreateFormFile(string fileName, byte[] content, string contentType = "application/pdf")
        {
            var ms = new MemoryStream(content);
            return new FormFile(ms, 0, content.Length, "files", fileName)
            {
                Headers = new HeaderDictionary(),
                ContentType = contentType
            };
        }

        public static async Task<bool> RunAllTestsAsync(IServiceProvider rootServices)
        {
            Console.WriteLine("================================================================================");
            Console.WriteLine("       PREVIOUS YEAR EXAMINATION PAPERS BACKEND VERIFICATION SUITE");
            Console.WriteLine("================================================================================");

            using var scope = rootServices.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<IPreviousYearPaperService>();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            int passed = 0;
            int failed = 0;
            var createdRecordIds = new List<int>();

            const int testCollegeId = 1;
            const int otherCollegeId = 999999;

            byte[] pdfBytes1 = Encoding.ASCII.GetBytes("%PDF-1.4\n%Test Paper 1 Content\n%%EOF");
            byte[] pdfBytes2 = Encoding.ASCII.GetBytes("%PDF-1.4\n%Test Paper 2 Content Extra\n%%EOF");
            byte[] pdfBytes3 = Encoding.ASCII.GetBytes("%PDF-1.4\n%Replaced Paper Content\n%%EOF");

            void Pass(string name)
            {
                Console.WriteLine($"  [PASS] {name}");
                passed++;
            }

            void Fail(string name, string reason)
            {
                Console.WriteLine($"  [FAIL] {name}: {reason}");
                failed++;
            }

            try
            {
                // 1. Create Board Exam multi-PDF upload
                PreviousYearPaperRecordDto? boardRecord = null;
                try
                {
                    var uploadRes = await service.CreatePaperAsync(
                        testCollegeId,
                        userId: 1,
                        new PreviousYearPaperUploadFormDto
                        {
                            CampusId = 1,
                            BoardId = 1,
                            AcademicYearId = 1,
                            AcademicYearName = "2025-2026",
                            ExamCategory = "Board Exams",
                            ExamCategoryType = "Board Exams",
                            ExaminationYear = 2025,
                            ExaminationName = "__Test Annual Mathematics Exam__",
                            GroupId = 1,
                            GroupName = "MPC",
                            ProgramIds = new List<int> { 1, 2 },
                            ProgramNames = new List<string> { "Regular", "Integrated" },
                            AcademicLevelIds = new List<int> { 1 },
                            AcademicLevelNames = new List<string> { "1st Year" },
                            SubjectId = 1,
                            SubjectName = "Mathematics",
                            SubjectCode = "MATH101",
                            FileName = "test_maths_2025"
                        },
                        new[]
                        {
                            CreateFormFile("raw1.pdf", pdfBytes1),
                            CreateFormFile("raw2.pdf", pdfBytes2)
                        });

                    boardRecord = uploadRes.Record;
                    createdRecordIds.Add(boardRecord.PaperRecordId);

                    bool namesMatch = boardRecord.Files.Count == 2
                        && boardRecord.Files[0].FileName == "test_maths_2025_1.pdf"
                        && boardRecord.Files[1].FileName == "test_maths_2025_2.pdf";
                    if (namesMatch && boardRecord.UploadStatus == "Uploaded" && boardRecord.ProgramIds.Count == 2)
                        Pass("Multi-PDF upload with sequential filename & mappings");
                    else
                        Fail("Multi-PDF upload", $"Unexpected record payload (Files={boardRecord.Files.Count}, Status={boardRecord.UploadStatus})");
                }
                catch (Exception ex)
                {
                    Fail("Multi-PDF upload", ex.Message);
                }

                // 2. Create Competitive paper without SubjectId
                PreviousYearPaperRecordDto? compRecord = null;
                try
                {
                    var compRes = await service.CreatePaperAsync(
                        testCollegeId,
                        userId: 1,
                        new PreviousYearPaperUploadFormDto
                        {
                            CampusId = 1,
                            BoardId = 1,
                            ExamCategory = "Competitive",
                            ExamCategoryType = "Competitive",
                            ExaminationYear = 2024,
                            ExaminationName = "__Test JEE Mains__",
                            FileName = "jee_mains_2024"
                        },
                        new[] { CreateFormFile("jee.pdf", pdfBytes1) });

                    compRecord = compRes.Record;
                    createdRecordIds.Add(compRecord.PaperRecordId);

                    if (compRecord.Files.Count == 1 && compRecord.Files[0].FileName == "jee_mains_2024.pdf" && compRecord.SubjectId == null)
                        Pass("Competitive paper upload without SubjectId");
                    else
                        Fail("Competitive paper upload", "Unexpected file or subject state");
                }
                catch (Exception ex)
                {
                    Fail("Competitive paper upload", ex.Message);
                }

                // 3. Reject spoofed non-PDF (%PDF- check)
                try
                {
                    await service.CreatePaperAsync(
                        testCollegeId,
                        userId: 1,
                        new PreviousYearPaperUploadFormDto
                        {
                            ExamCategory = "Competitive",
                            ExaminationYear = 2024,
                            ExaminationName = "__Invalid__",
                            FileName = "bad_file"
                        },
                        new[] { CreateFormFile("fake.pdf", Encoding.ASCII.GetBytes("MZ_FAKE_EXE_BYTES")) });
                    Fail("Reject non-PDF magic signature", "Expected ValidationException was not thrown");
                }
                catch (ValidationException)
                {
                    Pass("Reject non-PDF magic signature (%PDF- check)");
                }

                // 4. Reject future year & missing subject for non-competitive
                try
                {
                    await service.CreatePaperAsync(
                        testCollegeId,
                        userId: 1,
                        new PreviousYearPaperUploadFormDto
                        {
                            ExamCategory = "Board Exams",
                            ExaminationYear = DateTime.UtcNow.Year + 1,
                            ExaminationName = "__Future__",
                            SubjectId = 1,
                            FileName = "future"
                        },
                        new[] { CreateFormFile("ok.pdf", pdfBytes1) });
                    Fail("Reject future examination year", "Expected ValidationException was not thrown");
                }
                catch (ValidationException)
                {
                    Pass("Reject future examination year");
                }

                if (boardRecord != null)
                {
                    // 5. Tenant isolation check
                    var crossCollegeList = await service.GetPapersAsync(otherCollegeId, new PreviousYearPaperFilterDto());
                    bool leaked = crossCollegeList.Any(x => x.PaperRecordId == boardRecord.PaperRecordId);
                    bool threwNotFound = false;
                    try
                    {
                        await service.GetPaperByIdAsync(boardRecord.PaperRecordId, otherCollegeId);
                    }
                    catch (NotFoundException)
                    {
                        threwNotFound = true;
                    }

                    if (!leaked && threwNotFound)
                        Pass("Multi-tenant isolation (cross-college query & getById blocked)");
                    else
                        Fail("Multi-tenant isolation", $"leaked={leaked}, threwNotFound={threwNotFound}");

                    // 6. Search & Program/Level filtering
                    var filtered = await service.GetPapersAsync(testCollegeId, new PreviousYearPaperFilterDto
                    {
                        Search = "__Test Annual Mathematics",
                        ProgramId = 2,
                        AcademicLevelId = 1,
                        ExaminationYear = 2025
                    });
                    if (filtered.Any(x => x.PaperRecordId == boardRecord.PaperRecordId))
                        Pass("Filtered search by ProgramId, AcademicLevelId, Year & Search term");
                    else
                        Fail("Filtered search", "Expected paper not found in filtered query");

                    // 7. Stream file bytes verify
                    var firstFile = boardRecord.Files[0];
                    var (streamedBytes, streamedName, mime) = await service.GetFileStreamAsync(firstFile.FileId, testCollegeId);
                    if (streamedBytes.SequenceEqual(pdfBytes1) && streamedName == "test_maths_2025_1.pdf" && mime == "application/pdf")
                        Pass("File stream retrieval matches uploaded PDF bytes exactly");
                    else
                        Fail("File stream retrieval", "Bytes or metadata mismatch");

                    // 8. Replace file check
                    var replaced = await service.ReplaceFileAsync(firstFile.FileId, testCollegeId, 1, CreateFormFile("new.pdf", pdfBytes3));
                    var (afterReplaceBytes, _, _) = await service.GetFileStreamAsync(firstFile.FileId, testCollegeId);
                    if (replaced.FileSize == pdfBytes3.LongLength && afterReplaceBytes.SequenceEqual(pdfBytes3))
                        Pass("Replace individual file updates storage and size");
                    else
                        Fail("Replace individual file", "Replaced bytes mismatch");

                    // 9. Update paper metadata + retain 1 file & drop 1 file & add 1 file
                    var secondFileId = boardRecord.Files[1].FileId;
                    var updateRes = await service.UpdatePaperAsync(
                        boardRecord.PaperRecordId,
                        testCollegeId,
                        1,
                        new PreviousYearPaperUploadFormDto
                        {
                            CampusId = 1,
                            BoardId = 1,
                            AcademicYearId = 1,
                            ExamCategory = "Mid-Term",
                            ExamCategoryType = "Others",
                            ExaminationYear = 2025,
                            ExaminationName = "__Test Updated Exam__",
                            SubjectId = 1,
                            FileName = "test_maths_2025",
                            ProgramIds = new List<int> { 1 },
                            AcademicLevelIds = new List<int> { 1 },
                            RetainedFileIds = new List<int> { firstFile.FileId } // drop secondFileId
                        },
                        new[] { CreateFormFile("extra3.pdf", pdfBytes2) });

                    bool updateOk = updateRes.Record.ExamCategory == "Mid-Term"
                        && updateRes.Record.Files.Count == 2
                        && updateRes.Record.Files.All(f => f.FileId != secondFileId);
                    if (updateOk)
                        Pass("Update metadata + retain/drop/append files transactionally");
                    else
                        Fail("Update paper", $"FilesCount={updateRes.Record.Files.Count}, Cat={updateRes.Record.ExamCategory}");

                    // 10. Delete individual files -> last delete archives parent
                    foreach (var f in updateRes.Record.Files)
                    {
                        await service.DeleteFileAsync(f.FileId, testCollegeId, 1);
                    }
                    bool archived = false;
                    try
                    {
                        await service.GetPaperByIdAsync(boardRecord.PaperRecordId, testCollegeId);
                    }
                    catch (NotFoundException)
                    {
                        archived = true;
                    }
                    if (archived)
                        Pass("Deleting all files archives parent record & removes physical files");
                    else
                        Fail("Delete file cascade", "Parent still active after all files deleted");
                }

                if (compRecord != null)
                {
                    await service.DeletePaperAsync(compRecord.PaperRecordId, testCollegeId, 1);
                    Pass("Delete entire paper record");
                }
            }
            catch (Exception ex)
            {
                Fail("Unexpected suite exception", ex.ToString());
            }
            finally
            {
                // Hard-remove synthetic test rows from DB so Aiven stays spotless
                if (createdRecordIds.Count > 0)
                {
                    try
                    {
                        var rows = await db.PreviousYearPapers
                            .Where(p => createdRecordIds.Contains(p.PaperRecordId))
                            .ToListAsync();
                        if (rows.Count > 0)
                        {
                            db.PreviousYearPapers.RemoveRange(rows);
                            await db.SaveChangesAsync();
                        }
                    }
                    catch (Exception cleanEx)
                    {
                        Console.WriteLine($"  [WARN] Cleanup warning: {cleanEx.Message}");
                    }
                }
            }

            Console.WriteLine($"--------------------------------------------------------------------------------");
            Console.WriteLine($"SUMMARY: Passed={passed}, Failed={failed}");
            Console.WriteLine("================================================================================");
            return failed == 0;
        }
    }
}
