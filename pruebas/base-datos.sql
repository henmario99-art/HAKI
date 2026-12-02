-- Datos inventados.
insert into haki_meta(key,value) values
('migration_v1','{"completed":true}'),
('catalog_v1', jsonb_build_object('versionToken','v-1','config', jsonb_build_object('marca','HAKI','moneda','$','pais','SV','envioMeta',99.99,'envioCosto',1,'envioPorPrenda',true,'descuentoGeneral',0,
    'whatsapp','50300000000','nuevoDropIds', jsonb_build_array(1,3),'secretoInterno','NO-DEBE-SALIR'),
  'products', jsonb_build_array(
    jsonb_build_object('id',1,'codigo','PRU-01','nombre','Prenda Uno','precio',20,'categoria','Camisas','imagen','images/a.jpg','borrador',false,'tallas',jsonb_build_object('S',true,'M',true,'L',true,'XL',true),'notaInterna','NO-DEBE-SALIR'),
    jsonb_build_object('id',2,'codigo','PRU-02','nombre','Prenda Dos','precio',25.5,'descuento',10,'categoria','Shorts','imagen','images/b.jpg','borrador',false,'tallas',jsonb_build_object('S',true)),
    jsonb_build_object('id',3,'codigo','PRU-03','nombre','Borrador Secreto','precio',40,'categoria','Shorts','imagen','images/c.jpg','borrador',true,'tallas',jsonb_build_object('M',true))))),
('admin_extras_v1','{"theme":"Claro","profile":{"name":"HAKI","email":""},"blacklist":[],"members":[],"discountCodes":[{"id":"c1","code":"CREADOR10","active":true},{"id":"c2","code":"VIEJO","active":false}]}');
insert into haki_inventory(product_code,size,product_id,quantity) values
('PRU-01','S',1,5),('PRU-01','M',1,5),('PRU-01','L',1,0),('PRU-01','XL',1,1),
('PRU-02','S',2,1),('PRU-02','M',2,0),('PRU-02','L',2,0),('PRU-02','XL',2,0),
('PRU-03','S',3,0),('PRU-03','M',3,7),('PRU-03','L',3,0),('PRU-03','XL',3,0);
insert into haki_agencies(carrier,items) values ('pedidos-express','[{"name":"Agencia Prueba","department":"San Salvador","kind":"agencia","image":""}]');
-- Un pedido anterior con foto privada (para comprobar el enlace foto y pedido).
insert into haki_sales(id,sale_date,payload,created_at,updated_at) values
('11111111-1111-4111-8111-111111111111','2026-11-01','{"id":"11111111-1111-4111-8111-111111111111","numero":"HK-0001","fecha":"2026-11-01","canal":"Instagram","cliente":"Cliente Antiguo","lugarHorario":"","entrega":"C807","estado":"Pendiente","etapaEnvio":"Pedido tomado","dinero":"Pendiente","envio":4.5,"subtotal":20,"total":24.5,"items":[{"productId":1,"codigo":"PRU-01","nombre":"Prenda Uno","talla":"S","cantidad":1,"precio":20}],"fotoPaquete":"private:paquetes/migrado-1-foto.jpeg","weekStart":"2026-10-26","updatedAt":"2026-11-01T10:00:00.000Z","createdAt":"2026-11-01T10:00:00.000Z"}','2026-11-01','2026-11-01');
insert into haki_sessions(token_hash,expires_at) values (repeat('a',64), now()+interval '5 days'), (repeat('b',64), now()-interval '60 days');
