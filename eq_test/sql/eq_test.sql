CREATE SCHEMA IF NOT EXISTS `eq_test` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci ;
USE `eq_test` ;

CREATE TABLE IF NOT EXISTS `eq_test`.`employees` (
  `idemployees` INT NOT NULL AUTO_INCREMENT,
  `FIO` VARCHAR(255) NOT NULL,
  `phone` VARCHAR(50) NOT NULL,
  `cipher` VARCHAR(100) NOT NULL,
  PRIMARY KEY (`idemployees`),
  INDEX `idx_idemployees` (`idemployees` ASC) VISIBLE)
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eq_test`.`equipment` (
  `idEquipment` INT NOT NULL AUTO_INCREMENT,
  `Eq_name` VARCHAR(255) NOT NULL,
  `Devs` VARCHAR(255) NULL DEFAULT NULL,
  `Equipment_type` VARCHAR(100) NULL DEFAULT NULL,
  `last_test` DATE NULL DEFAULT NULL,
  `eq_state` VARCHAR(50) NULL DEFAULT NULL,
  PRIMARY KEY (`idEquipment`),
  INDEX `idx_idEquipment` (`idEquipment` ASC) VISIBLE,
  INDEX `idx_eq_state` (`eq_state` ASC) VISIBLE,
  INDEX `idx_last_test` (`last_test` ASC) VISIBLE)
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eq_test`.`equipment_test_reports` (
  `id` INT NOT NULL,
  `equipment_id` INT NOT NULL,
  `equipment_name` VARCHAR(255) NOT NULL,
  `tests_count` INT NULL DEFAULT NULL,
  `successful_tests` INT NULL DEFAULT NULL,
  `failed_tests` INT NULL DEFAULT NULL,
  `last_test_date` DATE NULL DEFAULT NULL,
  `report_month` INT NOT NULL,
  `report_year` INT NOT NULL,
  `created_at` DATETIME NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `unique_report` (`equipment_id` ASC, `report_year` ASC, `report_month` ASC) VISIBLE,
  INDEX `idx_report_period` (`report_year` ASC, `report_month` ASC) VISIBLE,
  INDEX `idx_equipment_name` (`equipment_name` ASC) VISIBLE,
  CONSTRAINT `fk_equipment_test_reports_equipment`
    FOREIGN KEY (`equipment_id`)
    REFERENCES `eq_test`.`equipment` (`idEquipment`))
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eq_test`.`protocole` (
  `idProtocole` INT NOT NULL AUTO_INCREMENT,
  `idEquipment` INT NOT NULL,
  `idEmployee` INT NOT NULL,
  `test_date` DATETIME NULL DEFAULT CURRENT_TIMESTAMP,
  `protocol_status` INT NULL DEFAULT NULL,
  PRIMARY KEY (`idProtocole`),
  INDEX `idx_idEquipment` (`idEquipment` ASC) VISIBLE,
  INDEX `idx_test_date` (`test_date` ASC) VISIBLE,
  INDEX `fk_protocole_employees` (`idEmployee` ASC) VISIBLE,
  CONSTRAINT `fk_protocole_employees`
    FOREIGN KEY (`idEmployee`)
    REFERENCES `eq_test`.`employees` (`idemployees`),
  CONSTRAINT `protocole_ibfk_1`
    FOREIGN KEY (`idEquipment`)
    REFERENCES `eq_test`.`equipment` (`idEquipment`)
    ON DELETE CASCADE)
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eq_test`.`total_tests` (
  `idtotal_tests` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(45) NOT NULL,
  `equip_type` VARCHAR(45) NOT NULL,
  PRIMARY KEY (`idtotal_tests`))
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `eq_test`.`test_list` (
  `idtest_list` INT NOT NULL AUTO_INCREMENT,
  `idpprotocole` INT NOT NULL,
  `exit_code` INT NULL DEFAULT '0',
  `test_name` VARCHAR(255) NULL DEFAULT NULL,
  `test_result` TEXT NULL DEFAULT NULL,
  `idTtotal_tests` INT NULL DEFAULT NULL,
  PRIMARY KEY (`idtest_list`),
  INDEX `idx_idpprotocole` (`idpprotocole` ASC) VISIBLE,
  INDEX `idx_exit_code` (`exit_code` ASC) VISIBLE,
  INDEX `fk_test_list_total_tests` (`idTtotal_tests` ASC) VISIBLE,
  CONSTRAINT `fk_test_list_total_tests`
    FOREIGN KEY (`idTtotal_tests`)
    REFERENCES `eq_test`.`total_tests` (`idtotal_tests`),
  CONSTRAINT `test_list_ibfk_1`
    FOREIGN KEY (`idpprotocole`)
    REFERENCES `eq_test`.`protocole` (`idProtocole`)
    ON DELETE CASCADE)
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `eq_test`.`users` (
  `user_id` INT NOT NULL AUTO_INCREMENT,
  `login` VARCHAR(255) NOT NULL,
  `password` VARCHAR(255) NOT NULL,
  `role` VARCHAR(50) NOT NULL,
  PRIMARY KEY (`user_id`),
  UNIQUE INDEX `login` (`login` ASC) VISIBLE,
  INDEX `idx_login` (`login` ASC) VISIBLE)
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_unicode_ci;

INSERT INTO total_tests (name, equip_type)
SELECT t.name, t.equip_type
FROM (
    SELECT 'Проверка системы охлаждения' AS name, 'Сервер' AS equip_type
    UNION ALL SELECT 'Проверка блока питания', 'Сервер'
    UNION ALL SELECT 'Проверка оперативной памяти', 'Сервер'
    UNION ALL SELECT 'Диагностика процессора', 'Сервер'
    UNION ALL SELECT 'Проверка накопителей', 'Сервер'
    UNION ALL SELECT 'Проверка сетевых портов', 'Коммутатор'
    UNION ALL SELECT 'Проверка пропускной способности', 'Коммутатор'
    UNION ALL SELECT 'Проверка стабильности соединения', 'Коммутатор'
    UNION ALL SELECT 'Диагностика процессора', 'Рабочая станция'
    UNION ALL SELECT 'Проверка оперативной памяти', 'Рабочая станция'
    UNION ALL SELECT 'Температурный тест', 'Рабочая станция'
    UNION ALL SELECT 'Проверка маршрутизации', 'Маршрутизатор'
    UNION ALL SELECT 'Проверка сетевых интерфейсов', 'Маршрутизатор'
    UNION ALL SELECT 'Проверка потери пакетов', 'Маршрутизатор'
) AS t
WHERE NOT EXISTS (
    SELECT 1 FROM total_tests AS existing
    WHERE existing.name = t.name AND existing.equip_type = t.equip_type
);
