// Only recognize the unambiguous canonical import format here. Every other
// format is included conservatively and parsed by the existing JS calculator.
export const productivityContextDateSql = `CASE WHEN "activity_time" ~ '^[0-9]{2}/[0-9]{2}/[0-9]{4} [0-9]{2}:[0-9]{2}:[0-9]{2}$' THEN substring("activity_time",7,4)||substring("activity_time",4,2)||substring("activity_time",1,2) ELSE NULL END`;

export const productivityContextIndexes = [
 ['idx_productivity_context_date',`((${productivityContextDateSql}))`],
 ['idx_productivity_context_identity',`("employee_number","movement_id",(lower(coalesce("movement_type",''))))`],
 ['idx_productivity_context_time',`("activity_time")`]
];

export function productivityContextSql(fields){
 const columns=fields.map(field=>`p."${field}"`).join(', ');
 return `WITH relevant AS MATERIALIZED (
  SELECT DISTINCT employee_number,movement_id,lower(coalesce(movement_type,'')) AS movement_kind
  FROM "productivity"
  WHERE (${productivityContextDateSql}) BETWEEN $1 AND $2
     OR (${productivityContextDateSql}) IS NULL
 ), context_times AS MATERIALIZED (
  SELECT DISTINCT p.activity_time FROM relevant r JOIN "productivity" p
   ON p.employee_number=r.employee_number AND p.movement_id=r.movement_id
   AND lower(coalesce(p.movement_type,''))=r.movement_kind
 )
 SELECT ${columns} FROM "productivity" p
 WHERE p.activity_time IN (SELECT activity_time FROM context_times)
 ORDER BY p.ctid`;
}
