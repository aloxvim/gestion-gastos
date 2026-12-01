<?php

namespace Models;

use Core\Database;
use Exception;

/**
 * Categorías de los movimientos. Son comunes a todos los usuarios y solo las
 * gestiona el propietario. Cada una indica para qué movimientos se puede
 * elegir (tipo): 'ingreso', 'retirada' o 'ambos'. Los "mover dinero" no
 * llevan categoría.
 */
class Categoria
{
    public const TIPOS = ['ingreso', 'retirada', 'ambos'];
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
        $sql = "SELECT cat.id, cat.nombre, cat.tipo,
                       COUNT(m.id) AS movimientos_usando
                FROM categorias cat
                LEFT JOIN movimientos m ON m.id_categoria = cat.id
                GROUP BY cat.id, cat.nombre, cat.tipo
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
     * Indica si una categoría se puede usar en un movimiento de ese tipo
     */
    public static function admiteTipo($categoria, $tipoMovimiento)
    {
        return $categoria['tipo'] === 'ambos' || $categoria['tipo'] === $tipoMovimiento;
    }

    /**
     * Comprueba que la categoría exista y sirva para el tipo de movimiento.
     * Devuelve el id (int) o null si no se indicó ninguna.
     */
    public function validarParaMovimiento($idCategoria, $tipoMovimiento)
    {
        if ($idCategoria === null || $idCategoria === '') {
            return null;
        }

        $categoria = $this->findById((int) $idCategoria);
        if (!$categoria) {
            throw new Exception("La categoría indicada no existe");
        }

        if (!self::admiteTipo($categoria, $tipoMovimiento)) {
            $para = $categoria['tipo'] === 'ingreso' ? 'ingresos' : 'gastos';
            throw new Exception("La categoría '{$categoria['nombre']}' solo se puede usar en {$para}");
        }

        return (int) $categoria['id'];
    }

    public function create($nombre, $tipo)
    {
        $this->validarDatos($nombre, $tipo);

        if ($this->findByName($nombre)) {
            throw new Exception("Ya existe una categoría con ese nombre");
        }

        return $this->db->insert('categorias', ['nombre' => $nombre, 'tipo' => $tipo]);
    }

    /**
     * Renombra o cambia el tipo. Se permite aunque esté en uso, salvo que el
     * nuevo tipo deje fuera movimientos que ya la tienen.
     */
    public function update($id, $nombre, $tipo)
    {
        $this->validarDatos($nombre, $tipo);

        $existente = $this->findByName($nombre);
        if ($existente && (int) $existente['id'] !== (int) $id) {
            throw new Exception("Ya existe una categoría con ese nombre");
        }

        if ($tipo !== 'ambos') {
            $incompatibles = $this->db->fetchColumn(
                "SELECT COUNT(*) FROM movimientos WHERE id_categoria = :id AND tipo <> :tipo",
                ['id' => $id, 'tipo' => $tipo]
            );
            if ($incompatibles > 0) {
                $otros = $tipo === 'ingreso' ? 'gastos' : 'ingresos';
                throw new Exception("No se puede cambiar el tipo: hay {$incompatibles} {$otros} con esta categoría");
            }
        }

        return $this->db->update('categorias', ['nombre' => $nombre, 'tipo' => $tipo], 'id = :id', ['id' => $id]);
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
     * ni el tipo, ni la cantidad ni la cuenta, el saldo queda igual.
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

        if ($destino['tipo'] !== 'ambos') {
            $incompatibles = $this->db->fetchColumn(
                "SELECT COUNT(*) FROM movimientos WHERE id_categoria = :id AND tipo <> :tipo",
                ['id' => $idOrigen, 'tipo' => $destino['tipo']]
            );
            if ($incompatibles > 0) {
                $para = $destino['tipo'] === 'ingreso' ? 'ingresos' : 'gastos';
                throw new Exception("'{$destino['nombre']}' solo admite {$para} y '{$origen['nombre']}' tiene {$incompatibles} movimiento(s) de otro tipo");
            }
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

    private function validarDatos($nombre, $tipo)
    {
        if ($nombre === '') {
            throw new Exception("El nombre de la categoría es obligatorio");
        }
        if (mb_strlen($nombre) > self::MAX_NOMBRE) {
            throw new Exception("El nombre no puede tener más de " . self::MAX_NOMBRE . " caracteres");
        }
        if (!in_array($tipo, self::TIPOS, true)) {
            throw new Exception("El tipo debe ser 'ingreso', 'retirada' o 'ambos'");
        }
    }
}
