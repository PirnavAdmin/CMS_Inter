using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Interfaces;
using CollegeManagement.API.Models;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MimeKit;
using System.Net.Mail;

namespace CollegeManagement.API.Services.Implementations
{
    public class EmailService : IEmailService
    {
        private readonly EmailSettings _settings;
        private readonly ILogger<EmailService>? _logger;

        public EmailService(IOptions<EmailSettings> options, ILogger<EmailService>? logger = null)
        {
            _settings = options.Value;
            _logger = logger;
        }

        public async Task SendEmailAsync(string toEmail, string subject, string body)
        {
            await SendEmailWithOptionsAsync(toEmail, subject, body);
        }

        public async Task SendEmailWithAttachmentAsync(string toEmail, string subject, string body, byte[] attachmentBytes, string attachmentFileName, string contentType = "application/pdf")
        {
            await SendEmailWithOptionsAsync(toEmail, subject, body, attachmentBytes, attachmentFileName, contentType);
        }

        public async Task SendEmailWithOptionsAsync(
            string toEmail,
            string subject,
            string body,
            byte[]? attachmentBytes = null,
            string? attachmentFileName = null,
            string contentType = "application/pdf",
            string? senderDisplayName = null,
            string? replyToEmail = null)
        {
            var trimmedTo = (toEmail ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(trimmedTo) || !MailAddress.TryCreate(trimmedTo, out var parsedTo))
            {
                throw new InvalidOperationException($"Invalid recipient email address: '{toEmail}'.");
            }
            if (parsedTo.Address.EndsWith("@college.local", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException($"Cannot send external email to placeholder address '{parsedTo.Address}'.");
            }
            if (string.IsNullOrWhiteSpace(_settings.SmtpServer) || string.IsNullOrWhiteSpace(_settings.SenderEmail) || string.IsNullOrWhiteSpace(_settings.Password))
            {
                throw new InvalidOperationException("SMTP email settings (SmtpServer, SenderEmail, Password) are not configured.");
            }

            var email = new MimeMessage();

            var fromName = string.IsNullOrWhiteSpace(senderDisplayName) ? _settings.SenderName : senderDisplayName.Trim();
            email.From.Add(new MailboxAddress(fromName, _settings.SenderEmail.Trim()));
            if (!string.IsNullOrWhiteSpace(replyToEmail) && MailAddress.TryCreate(replyToEmail.Trim(), out var parsedReplyTo))
            {
                email.ReplyTo.Add(MailboxAddress.Parse(parsedReplyTo.Address));
            }
            email.To.Add(MailboxAddress.Parse(parsedTo.Address));
            email.Subject = subject;

            var builder = new BodyBuilder
            {
                HtmlBody = body
            };

            if (attachmentBytes != null && attachmentBytes.Length > 0 && !string.IsNullOrWhiteSpace(attachmentFileName))
            {
                builder.Attachments.Add(attachmentFileName, attachmentBytes, ContentType.Parse(contentType));
            }

            email.Body = builder.ToMessageBody();

            var candidates = new List<string> { _settings.SmtpServer.Trim() };
            try
            {
                var ips = await System.Net.Dns.GetHostAddressesAsync(_settings.SmtpServer.Trim());
                var ipv4 = System.Linq.Enumerable.FirstOrDefault(ips, ip => ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork);
                if (ipv4 != null && !candidates.Contains(ipv4.ToString(), StringComparer.OrdinalIgnoreCase))
                {
                    candidates.Add(ipv4.ToString());
                }
            }
            catch
            {
                // Keep primary configured SMTP host
            }

            var socketOption = _settings.Port == 465
                ? SecureSocketOptions.SslOnConnect
                : SecureSocketOptions.StartTls;

            Exception? lastException = null;
            foreach (var targetHost in candidates)
            {
                try
                {
                    using var smtp = new MailKit.Net.Smtp.SmtpClient();
                    smtp.CheckCertificateRevocation = false;
                    smtp.ServerCertificateValidationCallback = (s, c, h, e) => true;
                    smtp.Timeout = 15000;

                    await smtp.ConnectAsync(targetHost, _settings.Port, socketOption);
                    await smtp.AuthenticateAsync(_settings.SenderEmail.Trim(), _settings.Password);
                    await smtp.SendAsync(email);
                    await smtp.DisconnectAsync(true);

                    _logger?.LogInformation("Email sent successfully to {Recipient} (Subject: {Subject})", parsedTo.Address, subject);
                    return;
                }
                catch (Exception ex) when (
                    ex is System.Net.Sockets.SocketException ||
                    ex is System.IO.IOException ||
                    ex is TimeoutException ||
                    ex is MailKit.Net.Smtp.SmtpProtocolException)
                {
                    lastException = ex;
                    _logger?.LogWarning(ex, "Transient SMTP delivery failure via {Host}:{Port} to {Recipient}", targetHost, _settings.Port, parsedTo.Address);
                }
                catch (Exception ex)
                {
                    _logger?.LogError(ex, "SMTP delivery failed permanently to {Recipient} (Subject: {Subject})", parsedTo.Address, subject);
                    throw;
                }
            }

            if (lastException != null)
            {
                _logger?.LogError(lastException, "SMTP delivery failed after retries to {Recipient} (Subject: {Subject})", parsedTo.Address, subject);
                throw lastException;
            }
        }
    }
}
