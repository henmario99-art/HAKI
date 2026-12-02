create trigger haki_sales_history_trigger after insert or update or delete on public.haki_sales for each row execute function public.haki_log_sale_history();
create trigger haki_sales_prevent_delete before delete on public.haki_sales for each row execute function public.haki_block_sale_delete();
