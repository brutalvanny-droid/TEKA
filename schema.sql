create table if not exists demo_products(id int primary key check(id between 0 and 2),name text not null,price int not null check(price>0),published boolean default true);
insert into demo_products(id,name,price) values(0,'Look urbain',24),(1,'Sac à main',12),(2,'Escarpins',18) on conflict do nothing;
