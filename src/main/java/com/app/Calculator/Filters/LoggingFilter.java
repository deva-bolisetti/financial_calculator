package com.app.Calculator.Filters;

import java.io.IOException;

import org.slf4j.LoggerFactory;
import org.slf4j.Logger;
import org.springframework.stereotype.Component;

import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class LoggingFilter implements Filter{
    private static final Logger log = LoggerFactory.getLogger(LoggingFilter.class);

    @Override
    public void doFilter(ServletRequest servletRequest, ServletResponse servletResponse, FilterChain filterChain)
            throws IOException, ServletException {
        HttpServletRequest request = (HttpServletRequest) servletRequest;
        if (isStaticResource(request)) {
            filterChain.doFilter(servletRequest, servletResponse);
            return;  // ←  to skip logging
        }
        log.info("New Request received from: {} | URL: {}", 
                 request.getRemoteAddr(), 
                 request.getRequestURI());

        long startTime = System.currentTimeMillis();
        try {
            filterChain.doFilter(servletRequest, servletResponse);
        } finally {
            // This runs AFTER the request is processed (post-filter logic)
            long endTime = System.currentTimeMillis();
            long executionTime = endTime - startTime;
            
            HttpServletResponse response = (HttpServletResponse) servletResponse;
            
            log.info("Request: {} {} | Status: {} | Time to complete request: {}ms", 
                     request.getMethod(),
                     request.getRequestURI(), 
                     response.getStatus(),
                     executionTime);
        }
        
    }

    private boolean isStaticResource(HttpServletRequest request) {
        String path = request.getRequestURI();
        return path.startsWith("/css/") || path.startsWith("/static/");
    }
    
}
