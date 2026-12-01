<?php

// ============================================
// CategoryController.php
// ============================================
// Categorías de movimientos. Cualquier usuario las consulta; solo el
// propietario las crea, edita, fusiona y elimina (rutas con OwnerMiddleware).

namespace Controllers;

use Core\Database;
use Models\Categoria;

class CategoryController
{
    private $categoriaModel;

    public function __construct()
    {
        $this->categoriaModel = new Categoria();
    }

    public function getAll()
    {
        try {
            jsonSuccess("Categorías obtenidas", ['categorias' => $this->categoriaModel->getAll()]);
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    public function create($userId)
    {
        try {
            [$nombre, $tipo] = $this->leerDatos();

            $id = $this->categoriaModel->create($nombre, $tipo);

            logAction($userId, "ha creado la categoría '{$nombre}'");

            jsonSuccess("Categoría creada", ['categoria_id' => $id], 201);
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    public function update($userId, $id)
    {
        try {
            $categoria = $this->categoriaModel->findById($id);
            if (!$categoria) {
                jsonError("Categoría no encontrada", 404);
            }

            [$nombre, $tipo] = $this->leerDatos();

            $this->categoriaModel->update($id, $nombre, $tipo);

            logAction($userId, "ha modificado la categoría '{$categoria['nombre']}'"
                . ($categoria['nombre'] !== $nombre ? " a '{$nombre}'" : ''));

            jsonSuccess("Categoría actualizada");
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    public function delete($userId, $id)
    {
        try {
            $categoria = $this->categoriaModel->findById($id);
            if (!$categoria) {
                jsonError("Categoría no encontrada", 404);
            }

            $this->categoriaModel->delete($id);

            logAction($userId, "ha eliminado la categoría '{$categoria['nombre']}'");

            jsonSuccess("Categoría eliminada");
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    /**
     * Fusiona la categoría :id en id_destino (sus movimientos pasan a la de destino)
     */
    public function merge($userId, $id)
    {
        try {
            $data = json_decode(file_get_contents('php://input'), true) ?? [];

            if (empty($data['id_destino'])) {
                jsonError("Elige la categoría con la que fusionar", 400);
            }

            $resultado = $this->categoriaModel->merge((int) $id, (int) $data['id_destino']);

            logAction($userId, "ha fusionado la categoría '{$resultado['origen']['nombre']}' en '{$resultado['destino']['nombre']}' ({$resultado['movidos']} movimientos)");

            jsonSuccess("Categorías fusionadas", ['movidos' => $resultado['movidos']]);
        } catch (\Exception $e) {
            $this->handleError($e);
        }
    }

    private function leerDatos()
    {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];

        return [
            sanitize((string) ($data['nombre'] ?? '')),
            (string) ($data['tipo'] ?? 'ambos'),
        ];
    }

    /**
     * Si falta la tabla categorias, avisa de que hay que aplicar la migración
     */
    private function handleError(\Exception $e)
    {
        if (!Database::getInstance()->tableExists('categorias')) {
            jsonError("Falta actualizar la base de datos: aplica la migración 003_categorias.sql", 500);
        }

        jsonError($e->getMessage(), 400);
    }
}
