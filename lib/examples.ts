export interface Example {
  id: string;
  label: string;
  text: string;
}

export const OPENAPI_3_EXAMPLE = `openapi: "3.0.3"
info:
  title: Catálogo de mascotas
  description: |
    Contrato de ejemplo en **OpenAPI 3.0.3**. Edítelo a la izquierda y la
    documentación de la derecha se actualiza al instante.
  version: 1.0.0
servers:
  - url: https://api.ejemplo.com/v1
    description: Producción
  - url: http://localhost:8080/v1
    description: Desarrollo
tags:
  - name: mascotas
    description: Alta, baja y consulta de mascotas
paths:
  /pets:
    get:
      tags: [mascotas]
      operationId: listPets
      summary: Lista mascotas
      description: Devuelve las mascotas registradas, opcionalmente filtradas por especie.
      parameters:
        - name: species
          in: query
          description: Filtra por especie
          required: false
          schema:
            type: string
            enum: [perro, gato, otro]
        - name: limit
          in: query
          required: false
          schema:
            type: integer
            format: int32
            minimum: 1
            maximum: 100
            default: 20
      responses:
        "200":
          description: Lista de mascotas
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/Pet"
        "default":
          $ref: "#/components/responses/Error"
    post:
      tags: [mascotas]
      operationId: createPet
      summary: Registra una mascota
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/NewPet"
      responses:
        "201":
          description: Mascota creada
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Pet"
        "400":
          description: Datos inválidos
  /pets/{petId}:
    parameters:
      - $ref: "#/components/parameters/PetId"
    get:
      tags: [mascotas]
      operationId: getPet
      summary: Obtiene una mascota
      responses:
        "200":
          description: Mascota
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Pet"
        "404":
          $ref: "#/components/responses/NotFound"
    delete:
      tags: [mascotas]
      operationId: deletePet
      summary: Elimina una mascota
      responses:
        "204":
          description: Eliminada
        "404":
          $ref: "#/components/responses/NotFound"
components:
  parameters:
    PetId:
      name: petId
      in: path
      required: true
      description: Identificador de la mascota
      schema:
        type: string
  schemas:
    NewPet:
      type: object
      required: [name, species]
      properties:
        name:
          type: string
          maxLength: 100
          description: Nombre de la mascota
          example: Luna
        species:
          type: string
          enum: [perro, gato, otro]
        birthDate:
          type: string
          format: date
        chipNumber:
          type: string
          maxLength: 17
          description: Número del microchip
        ownerRfc:
          type: string
          maxLength: 13
          description: Descifrar el valor de este campo con la llave privada (accesoPrivado) obtenida del api de seguridad con el cifrado RSA/ECB/OAEPWithSHA-256AndMGF1Padding encoding UTF-8.
          example: BAZ007363672
        tags:
          type: array
          maxItems: 5
          items:
            type: string
    Pet:
      allOf:
        - $ref: "#/components/schemas/NewPet"
        - type: object
          required: [id]
          properties:
            id:
              type: string
              format: uuid
    Error:
      type: object
      required: [code, message]
      properties:
        code:
          type: integer
          format: int32
        message:
          type: string
  responses:
    NotFound:
      description: Mascota no encontrada
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/Error"
    Error:
      description: Error inesperado
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/Error"
`;

export const SWAGGER_2_EXAMPLE = `swagger: "2.0"
info:
  title: Catálogo de mascotas (Swagger 2.0)
  description: Contrato de ejemplo en Swagger 2.0.
  version: 1.0.0
host: api.ejemplo.com
basePath: /v1
schemes:
  - https
consumes:
  - application/json
produces:
  - application/json
tags:
  - name: mascotas
    description: Alta, baja y consulta de mascotas
paths:
  /pets:
    get:
      tags: [mascotas]
      operationId: listPets
      summary: Lista mascotas
      parameters:
        - name: species
          in: query
          type: string
          enum: [perro, gato, otro]
        - name: limit
          in: query
          type: integer
          format: int32
          default: 20
      responses:
        "200":
          description: Lista de mascotas
          schema:
            type: array
            items:
              $ref: "#/definitions/Pet"
    post:
      tags: [mascotas]
      operationId: createPet
      summary: Registra una mascota
      parameters:
        - name: body
          in: body
          required: true
          schema:
            $ref: "#/definitions/NewPet"
      responses:
        "201":
          description: Mascota creada
          schema:
            $ref: "#/definitions/Pet"
        "400":
          description: Datos inválidos
  /pets/{petId}:
    get:
      tags: [mascotas]
      operationId: getPet
      summary: Obtiene una mascota
      parameters:
        - name: petId
          in: path
          required: true
          type: string
      responses:
        "200":
          description: Mascota
          schema:
            $ref: "#/definitions/Pet"
        "404":
          description: Mascota no encontrada
          schema:
            $ref: "#/definitions/Error"
    delete:
      tags: [mascotas]
      operationId: deletePet
      summary: Elimina una mascota
      parameters:
        - name: petId
          in: path
          required: true
          type: string
      responses:
        "204":
          description: Eliminada
definitions:
  NewPet:
    type: object
    required: [name, species]
    properties:
      name:
        type: string
        example: Luna
      species:
        type: string
        enum: [perro, gato, otro]
      birthDate:
        type: string
        format: date
  Pet:
    type: object
    required: [id, name, species]
    properties:
      id:
        type: string
        format: uuid
      name:
        type: string
      species:
        type: string
        enum: [perro, gato, otro]
      birthDate:
        type: string
        format: date
  Error:
    type: object
    required: [code, message]
    properties:
      code:
        type: integer
        format: int32
      message:
        type: string
`;

export const EXAMPLES: Example[] = [
  { id: 'openapi-3', label: 'OpenAPI 3.0.3 — Catálogo de mascotas', text: OPENAPI_3_EXAMPLE },
  { id: 'swagger-2', label: 'Swagger 2.0 — Catálogo de mascotas', text: SWAGGER_2_EXAMPLE },
];

export const DEFAULT_EXAMPLE = OPENAPI_3_EXAMPLE;

export const ASYNCAPI_3_EXAMPLE = `asyncapi: 3.0.0
info:
  title: Eventos de mascotas
  version: 1.0.0
  description: Contrato de mensajes de ejemplo en AsyncAPI 3.0.
defaultContentType: application/json
servers:
  desarrollo:
    host: localhost:9092
    protocol: kafka
    description: Entorno de desarrollo
    security:
      - $ref: '#/components/securitySchemes/plaintext'
    bindings:
      kafka:
        x-partitions: 1
channels:
  mascotas-registradas:
    address: mascotas.registradas.v1
    description: Se publica cada vez que se registra una mascota
    messages:
      mascotaRegistrada:
        $ref: '#/components/messages/MascotaRegistrada'
    servers:
      - $ref: '#/servers/desarrollo'
    x-messageCompatibility: FORWARD
operations:
  publicarMascotaRegistrada:
    action: send
    channel:
      $ref: '#/channels/mascotas-registradas'
    summary: Publica el evento de alta
  recibirMascotaRegistrada:
    action: receive
    channel:
      $ref: '#/channels/mascotas-registradas'
    summary: Consume el evento de alta
components:
  securitySchemes:
    plaintext:
      type: userPassword
  messages:
    MascotaRegistrada:
      name: MascotaRegistrada
      title: Mascota registrada
      contentType: application/json
      payload:
        $ref: '#/components/schemas/Mascota'
  schemas:
    Mascota:
      type: object
      required: [id, nombre]
      properties:
        id:
          type: string
          format: uuid
        nombre:
          type: string
          maxLength: 100
        especie:
          type: string
          enum: [perro, gato, otro]
`;
