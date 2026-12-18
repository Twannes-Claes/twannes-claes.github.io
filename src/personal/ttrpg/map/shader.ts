/** A shader program the browser is still making. Asking whether it linked waits until it is. */
export function startProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | null
{
    const program = gl.createProgram();

    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const)
    {
        const shader = gl.createShader(type);

        if (!shader)
            return null;

        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }

    gl.linkProgram(program);

    return program;
}

/** A linked and picked shader program, or null where the browser cannot make one. */
export function programOf(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | null
{
    const program = startProgram(gl, vertex, fragment);

    if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS))
        return null;

    gl.useProgram(program);

    return program;
}
