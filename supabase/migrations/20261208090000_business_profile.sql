-- Business profile: what the business does, where it is and how to reach it.
-- Captured when Camluk creates a tenant and fed to the AI engine as context, so prospecting
-- and outreach can be tailored to the business instead of knowing only its name.

alter table public.businesses
    add column industry text,
    add column description text,
    add column city text,
    add column country text,
    add column phone text,
    add column email text,
    add column website text,
    add column timezone text not null default 'Africa/Harare',
    add column currency text not null default 'USD';

alter table public.businesses
    add constraint businesses_industry_len check (industry is null or char_length(industry) <= 80),
    add constraint businesses_description_len check (description is null or char_length(description) <= 1000),
    add constraint businesses_city_len check (city is null or char_length(city) <= 80),
    add constraint businesses_country_len check (country is null or char_length(country) <= 80),
    add constraint businesses_phone_len check (phone is null or char_length(phone) <= 40),
    add constraint businesses_email_len check (email is null or char_length(email) <= 254),
    add constraint businesses_website_len check (website is null or char_length(website) <= 255),
    add constraint businesses_timezone_len check (char_length(timezone) between 1 and 64),
    add constraint businesses_currency_code check (currency ~ '^[A-Z]{3}$');
