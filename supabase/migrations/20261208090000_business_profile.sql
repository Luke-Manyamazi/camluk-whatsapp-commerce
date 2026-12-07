-- Business profile: what the business does, where it is and how to reach it.
-- Captured when Camluk creates a tenant and fed to the AI engine as context, so prospecting
-- and outreach can be tailored to the business instead of knowing only its name.

alter table public.businesses
    add column if not exists industry text,
    add column if not exists description text,
    add column if not exists city text,
    add column if not exists country text,
    add column if not exists phone text,
    add column if not exists email text,
    add column if not exists website text,
    add column if not exists timezone text not null default 'Africa/Harare',
    add column if not exists currency text not null default 'USD';

-- Safe to re-run: some databases already had these columns added by hand.
alter table public.businesses
    drop constraint if exists businesses_industry_len,
    drop constraint if exists businesses_description_len,
    drop constraint if exists businesses_city_len,
    drop constraint if exists businesses_country_len,
    drop constraint if exists businesses_phone_len,
    drop constraint if exists businesses_email_len,
    drop constraint if exists businesses_website_len,
    drop constraint if exists businesses_timezone_len,
    drop constraint if exists businesses_currency_code;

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
