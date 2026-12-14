package com.fithub.adminunguarded.interfaces;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Rota de admin no método, sem prefixo na classe e sem nenhum @PreAuthorize. */
@RestController
public class MetricsController {

    @GetMapping({"/me", "admin/metrics"})
    public String metrics() {
        return "";
    }
}
