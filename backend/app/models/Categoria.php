<?php

namespace Models;

use Core\Database;
use Exception;

/**
 * Categorías de los movimientos. Son comunes a todos los usuarios y solo las
 * gestiona el propietario. Cualquier categoría sirve para cualquier ingreso o
 * gasto (sin reglas por tipo: cada uno clasifica como quiere). Los "mover
 * dinero" no llevan categoría.
 */
class Categoria
{
    public const MAX_NOMBRE = 50;

    private $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    /**
     * Todas las categorías, con cuántos movimientos (de todos los usuarios) las usan
     */
    public function getAll()
    {
        $sql = "SELECT cat.id, cat.nombre,
                       COUNT(m.id) AS movimientos_usando
                FROM categorias cat
                LEFT JOIN movimientos m ON m.id_categoria = cat.id
                GROUP BY cat.id, cat.nombre
                ORDER BY cat.nombre ASC";
        return $this->db->fetchAll($sql);
    }

    public function findById($id)
    {
        return $this->db->fetchOne("SELECT * FROM categorias WHERE id = :id", ['id' => $id]);
    }

    /**
     * Búsqueda por nombre (la colación ignora mayúsculas y tildes). Se usa al importar.
     */
    public function findByName($nombre)
    {
        return $this->db->fetchOne("SELECT * FROM categorias WHERE nombre = :nombre", ['nombre' => trim((string) $nombre)]);
    }

    /**
     * Comprueba que la categoría exista. Devuelve el id (int) o null si no se
     * indicó ninguna.
     */
    public function validarParaMovimiento($idCategoria)
    {
        if ($idCategoria === null || $idCategoria === '') {
            return null;
        }

        $categoria = $this->findById((int) $idCategoria);
        if (!$categoria) {
            throw new Exception("La categoría indicada no existe");
        }

        return (int) $categoria['id'];
    }

    public function create($nombre)
    {
        $this->validarNombre($nombre);

        if ($this->findByName($nombre)) {
            throw new Exception("Ya existe una categoría con ese nombre");
        }

        return $this->db->insert('categorias', ['nombre' => $nombre]);
    }

    /**
     * Renombra una categoría (aunque esté en uso)
     */
    public function update($id, $nombre)
    {
        $this->validarNombre($nombre);

        $existente = $this->findByName($nombre);
        if ($existente && (int) $existente['id'] !== (int) $id) {
            throw new Exception("Ya existe una categoría con ese nombre");
        }

        return $this->db->update('categorias', ['nombre' => $nombre], 'id = :id', ['id' => $id]);
    }

    public function countMovimientos($id)
    {
        return (int) $this->db->fetchColumn("SELECT COUNT(*) FROM movimientos WHERE id_categoria = :id", ['id' => $id]);
    }

    /**
     * Elimina una categoría sin movimientos (la FK es RESTRICT de todos modos)
     */
    public function delete($id)
    {
        $enUso = $this->countMovimientos($id);
        if ($enUso > 0) {
            throw new Exception("No se puede eliminar: la usan {$enUso} movimiento(s). Fusiónala con otra categoría");
        }

        return $this->db->delete('categorias', 'id = :id', ['id' => $id]);
    }

    /**
     * Pasa todos los movimientos de $idOrigen a $idDestino y elimina $idOrigen.
     * Devuelve el número de movimientos cambiados.
     *
     * El UPDATE dispara el trigger de balance de cada fila, pero como no cambian
     * ni el tipo, ni la cantidad, ni la cuenta, el saldo queda igual.
     */
    public function merge($idOrigen, $idDestino)
    {
        if ((int) $idOrigen === (int) $idDestino) {
            throw new Exception("Elige una categoría distinta para fusionar");
        }

        $origen = $this->findById($idOrigen);
        $destino = $this->findById($idDestino);
        if (!$origen || !$destino) {
            throw new Exception("Categoría no encontrada");
        }


        // Transacción propia salvo que ya haya una abierta
        $pdo = $this->db->getConnection();
        $propia = !$pdo->inTransaction();
        if ($propia) {
            $pdo->beginTransaction();
        }
        try {
            $movidos = $this->db->update(
                'movimientos',
                ['id_categoria' => $idDestino],
                'id_categoria = :origen',
                ['origen' => $idOrigen]
            );
            // Los presupuestos también pasan a la categoría de destino
            (new Presupuesto())->moverCategoria($idOrigen, $idDestino);
            $this->db->delete('categorias', 'id = :id', ['id' => $idOrigen]);
            if ($propia) {
                $pdo->commit();
            }
        } catch (\Throwable $e) {
            if ($propia) {
                $pdo->rollBack();
            }
            throw $e;
        }

        return [
            'movidos' => $movidos,
            'origen' => $origen,
            'destino' => $destino,
        ];
    }

    private function validarNombre($nombre)
    {
        if ($nombre === '') {
            throw new Exception("El nombre de la categoría es obligatorio");
        }
        if (mb_strlen($nombre) > self::MAX_NOMBRE) {
            throw new Exception("El nombre no puede tener más de " . self::MAX_NOMBRE . " caracteres");
        }
    }
}
