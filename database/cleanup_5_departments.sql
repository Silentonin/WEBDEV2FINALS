-- Keep only IT1, HR1, Finance1, Operations1, Sales1 (ids 201, 207, 213, 219, 225).
-- Removes every other department together with its users, requests and orders.
begin;

-- Safety net: if a kept request somehow points at a user who is about to be removed, detach it
update requests set user_id = null
 where user_id in (select user_id from users where department_id not in (201, 207, 213, 219, 225));
update requests set approved_by = null
 where approved_by in (select user_id from users where department_id not in (201, 207, 213, 219, 225));

delete from requests   where department_id not in (201, 207, 213, 219, 225);
delete from orders     where department_id not in (201, 207, 213, 219, 225);
delete from users      where department_id not in (201, 207, 213, 219, 225);
delete from department where department_id not in (201, 207, 213, 219, 225);

commit;
