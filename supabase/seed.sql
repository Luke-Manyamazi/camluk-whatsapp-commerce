-- Local development seed: the Camluk business and its service catalogue, as published
-- on camluk.co.za (December 2026). Production data is managed from the dashboard.

insert into businesses (name, slug)
values ('Camluk Technologies', 'camluk')
on conflict (slug) do nothing;

insert into services (business_id, name, category, description, active)
select b.id, s.name, s.category, s.description, true
from businesses b
cross join (values
  ('Business Software', 'business-software',
   'Practical business software built around how the team works: customers, sales, orders, stock, balances, operations and reporting in one system instead of paper, spreadsheets and scattered WhatsApp messages. Dashboards for owners, workflow tools, role-based access and integrations.'),
  ('AI, Automation & Cloud', 'ai-automation',
   'AI-assisted workflows and internal tools, automated notifications, reports and repetitive tasks, cloud hosting and deployment, secure API integrations, monitoring and maintenance. Chosen around measurable business value. Includes custom AI assistants, process automation, data pipelines, AI analytics and AI strategy consulting.'),
  ('WhatsApp Commerce', 'whatsapp-commerce',
   'WhatsApp-connected business tools: enquiry and lead capture, structured customer conversations and follow-ups, order and sales workflows, automation for repetitive customer interactions, and dashboards beyond the chat window. For businesses already using WhatsApp every day.'),
  ('Web Development', 'web-development',
   'Fast, professional business websites, landing pages and web applications that build credibility, capture enquiries and turn online attention into conversations and sales. Mobile-first, SEO-conscious, performance-focused, with ongoing maintenance.'),
  ('IT Support & Systems', 'it-support',
   'Remote and on-site technical support: users, devices, printers, connectivity, Microsoft 365, business applications, backups, security and maintenance checks, deployments and upgrades. Project-based support without the cost of a full-time specialist.'),
  ('NuSite — AI Website Transformation', 'ai-products',
   'AI tool that turns an outdated website (pasted code, URL, ZIP or GitHub repo) into a modern, responsive site ready to deploy. Starter free (5 transforms/month), Pro $10/month, Premium $20/month.'),
  ('Chenesa — AI Email Cleaner', 'ai-products',
   'Connects to Gmail, Outlook, Yahoo, iCloud or IMAP and uses AI to remove spam, marketing and social clutter while keeping important email such as payslips and receipts. Free tier, Basic $7/month, Pro $15/month.'),
  ('Camluk Academy', 'training',
   'Practical computer skills courses, starting with Introduction to Computers (hardware, software, Windows, Microsoft Word and Excel), with quizzes and certificates.')
) as s(name, category, description)
where b.slug = 'camluk'
  and not exists (
    select 1 from services existing where existing.business_id = b.id and existing.name = s.name
  );
