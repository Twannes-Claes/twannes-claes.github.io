/** Waits for the graphics driver without holding up the page. */
async function until(done: () => boolean)
{
    while (!done())
        await new Promise((resolve) => setTimeout(resolve, 50));
}

/** A shader program the browser is still making. Asking whether it linked waits until it is. */
function startProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | null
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

/**
 * A shader program made in the background, as that takes seconds the first time in a browser and
 * would freeze the page. Null where the browser cannot make one.
 */
export async function programOf(gl: WebGL2RenderingContext, vertex: string, fragment: string): Promise<WebGLProgram | null>
{
    // Asked for first, as asking waits for all the driver was given before, the whole shader too.
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    const program = startProgram(gl, vertex, fragment);

    if (!program)
        return null;

    await until(() => gl.isContextLost() || !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));

    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        return null;

    gl.useProgram(program);
    // One pixel, as the driver does the last of its work on the first draw.
    gl.viewport(0, 0, 1, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const drawn = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);

    gl.flush();
    await until(() => gl.isContextLost() || !drawn || gl.getSyncParameter(drawn, gl.SYNC_STATUS) === gl.SIGNALED);

    return program;
}
