INSERT INTO device_specs (model_key, brand, model, wifi, ports, source_url, verified)
VALUES ('ER605', 'TP-Link Omada', 'ER605', 'Wired only',
        '5 Gigabit Ethernet ports', 'https://www.tp-link.com/us/business-networking/vpn-router/er605/v2/', true)
ON CONFLICT (model_key) DO NOTHING;
